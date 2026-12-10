import { ZodError } from "zod";
import { GatewayError, type AdapterErrorCategory } from "./types";

export type PublicErrorType =
  | "invalid_request_error"
  | "authentication_error"
  | "permission_error"
  | "rate_limit_error"
  | "server_error";

export type PublicErrorBody = {
  error: {
    message: string;
    type: PublicErrorType;
    param: string | null;
    code: string;
    request_id?: string;
  };
};

export type NormalizedError = {
  status: number;
  body: PublicErrorBody;
  /** Only set for genuine public rate limits, never for raw upstream quotas. */
  retryAfterSeconds?: number;
};

const CATEGORY_DEFAULT_STATUS: Record<AdapterErrorCategory, number> = {
  auth: 401,
  invalid_request: 400,
  not_found: 404,
  rate_limit: 429,
  quota: 429,
  timeout: 504,
  unavailable: 502,
  server_error: 502,
  cancelled: 499,
  unknown: 500,
};

const CATEGORY_DEFAULT_TYPE: Record<AdapterErrorCategory, PublicErrorType> = {
  auth: "authentication_error",
  invalid_request: "invalid_request_error",
  not_found: "invalid_request_error",
  rate_limit: "rate_limit_error",
  quota: "rate_limit_error",
  timeout: "server_error",
  unavailable: "server_error",
  server_error: "server_error",
  cancelled: "server_error",
  unknown: "server_error",
};

const CATEGORY_DEFAULT_CODE: Record<AdapterErrorCategory, string> = {
  auth: "invalid_api_key",
  invalid_request: "invalid_request",
  not_found: "model_not_found",
  rate_limit: "rate_limit_exceeded",
  quota: "quota_exceeded",
  timeout: "upstream_timeout",
  unavailable: "provider_unavailable",
  server_error: "upstream_error",
  cancelled: "request_cancelled",
  unknown: "internal_error",
};

function publicMessage(err: GatewayError): string {
  const message = err.message?.trim();
  if (!message) return "The request failed.";
  // Never leak a stack trace or an upstream bearer token if one somehow made
  // it into an error message. Only credential-shaped tokens are redacted, so
  // curated text like "Provide a Bearer API key." survives intact.
  return message
    .replace(/\bBearer\s+([A-Za-z0-9._-]{3,})/gi, (match, token: string) =>
      /[0-9_.-]/.test(token) || token.length >= 16
        ? "Bearer [redacted]"
        : match,
    )
    .replace(/\s+at\s+[^\n]+:\d+:\d+/g, "")
    .slice(0, 800);
}

function normalizeZodError(err: ZodError): NormalizedError {
  const issue = err.issues[0];
  const path = issue?.path?.join(".");
  const raw = issue?.message ?? "Invalid request";
  const message =
    path && !raw.toLowerCase().includes(path.toLowerCase())
      ? `${path}: ${raw}`
      : raw;
  return {
    status: 400,
    body: {
      error: {
        message:
          path === "model"
            ? "Invalid request: model must be a non-empty model identifier."
            : message,
        type: "invalid_request_error",
        param: path || null,
        code: "invalid_request",
      },
    },
  };
}

function mapGatewayError(err: GatewayError): NormalizedError {
  let status = err.status || CATEGORY_DEFAULT_STATUS[err.category] || 500;
  let type = CATEGORY_DEFAULT_TYPE[err.category] ?? "server_error";
  let code = CATEGORY_DEFAULT_CODE[err.category] ?? "internal_error";
  let param: string | null = null;

  const details = err.details as
    | { param?: unknown; code?: unknown; retryAfterSeconds?: unknown; upstreamStatus?: unknown }
    | undefined;

  if (typeof details?.param === "string" && details.param.length <= 120) {
    param = details.param;
  }
  const explicitCode =
    typeof details?.code === "string" && details.code.length <= 120
      ? details.code
      : undefined;
  if (explicitCode) {
    code = explicitCode;
  }

  if (err.category === "auth") {
    status = err.status === 403 ? 403 : 401;
    type = status === 403 ? "permission_error" : "authentication_error";
    code = status === 403 ? "permission_denied" : "invalid_api_key";
  } else if (err.category === "invalid_request") {
    status = 400;
    type = "invalid_request_error";
  } else if (err.category === "not_found") {
    status = 404;
    type = "invalid_request_error";
    code = "model_not_found";
  } else if (err.category === "rate_limit") {
    status = 429;
    type = "rate_limit_error";
  } else if (err.category === "quota") {
    status = 429;
    type = "rate_limit_error";
    code = "quota_exceeded";
  } else if (err.category === "timeout") {
    status = 504;
    type = "server_error";
    code = "upstream_timeout";
  } else if (err.category === "unavailable") {
    // 503 means the gateway itself cannot serve right now (config/outage);
    // a provider failure is 502. Never turn a config error into "provider down".
    status = err.status === 503 ? 503 : 502;
    type = "server_error";
    if (!explicitCode) {
      code = status === 503 ? "service_unavailable" : "provider_unavailable";
    }
  } else if (err.category === "server_error") {
    // Preserve a meaningful upstream status only when it is one of the
    // documented gateway failures; otherwise normalize to 502.
    status = status === 504 ? 504 : 502;
    type = "server_error";
  } else if (err.category === "cancelled") {
    // 499 is an nginx convention, not a valid HTTP client status. A cancelled
    // request normally has no reader left; if one exists, fail server-side.
    status = 500;
    type = "server_error";
    code = "request_cancelled";
  }

  const retryAfter =
    typeof details?.retryAfterSeconds === "number" &&
    Number.isFinite(details.retryAfterSeconds) &&
    details.retryAfterSeconds > 0
      ? Math.ceil(details.retryAfterSeconds)
      : undefined;

  return {
    status,
    body: {
      error: {
        message: publicMessage(err),
        type,
        param,
        code,
      },
    },
    ...(err.category === "rate_limit" || err.category === "quota"
      ? { retryAfterSeconds: retryAfter }
      : {}),
  };
}

/**
 * Convert every server-side failure into a predictable OpenAI-compatible
 * public error. Internal stack traces, Zod issue arrays, provider credentials
 * and raw upstream envelopes stay in server logs.
 */
export function normalizePublicError(
  err: unknown,
  requestId?: string,
): NormalizedError {
  let normalized: NormalizedError;

  if (err instanceof GatewayError) {
    normalized = mapGatewayError(err);
  } else if (err instanceof ZodError) {
    normalized = normalizeZodError(err);
  } else if (err instanceof SyntaxError) {
    normalized = {
      status: 400,
      body: {
        error: {
          message: "Invalid JSON body.",
          type: "invalid_request_error",
          param: null,
          code: "invalid_json",
        },
      },
    };
  } else {
    normalized = {
      status: 500,
      body: {
        error: {
          message: "Internal server error.",
          type: "server_error",
          param: null,
          code: "internal_error",
        },
      },
    };
  }

  if (requestId) {
    normalized.body.error.request_id = requestId;
  }
  return normalized;
}

export function errorResponse(
  err: unknown,
  opts?: { requestId?: string; headers?: HeadersInit },
): Response {
  const normalized = normalizePublicError(err, opts?.requestId);
  const headers = new Headers(opts?.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (opts?.requestId) headers.set("X-Request-Id", opts.requestId);
  if (normalized.retryAfterSeconds) {
    headers.set("Retry-After", String(normalized.retryAfterSeconds));
  }
  return Response.json(normalized.body, {
    status: normalized.status,
    headers,
  });
}

/** Public alias kept for older imports. */
export function toOpenAIError(err: unknown) {
  const normalized = normalizePublicError(err);
  return { status: normalized.status, body: normalized.body };
}

export function logServerError(
  err: unknown,
  context: { requestId: string; route: string; extra?: Record<string, unknown> },
) {
  const category = err instanceof GatewayError ? err.category : "internal";
  const status = err instanceof GatewayError ? err.status : 500;
  const details =
    err instanceof GatewayError && err.details
      ? JSON.stringify(err.details).slice(0, 2000)
      : undefined;

  console.error(
    JSON.stringify({
      level: "error",
      scope: "mabdaa_api",
      route: context.route,
      request_id: context.requestId,
      category,
      status,
      message: err instanceof Error ? err.message : String(err),
      details,
      ...context.extra,
    }),
  );
}
