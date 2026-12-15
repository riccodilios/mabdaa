import type {
  AdapterHealth,
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  InferenceAdapter,
  StreamChunk,
  BackendType,
} from "../types";
import { GatewayError } from "../types";
import type { ModelCapabilities } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { inferCapabilities } from "../capabilities";
import {
  normalizeAssistantMessage,
  normalizeStreamChunk,
  normalizeFinishReason,
} from "../tools";

type CompatibleAdapterOptions = {
  type: BackendType;
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultTimeoutMs?: number;
  /** Optional query string for model discovery (e.g. FreeLLMAPI ready-only). */
  modelsQuery?: string;
  /** Extra headers returned by some backends (e.g. FreeLLMAPI X-Routed-Via). */
  extractProvider?: (headers: Headers) => string | undefined;
  extractActualModel?: (
    body: Record<string, unknown>,
    headers: Headers,
    requested: string,
  ) => string;
  /** Provider-specific capability knowledge, per model. */
  capabilitiesHint?: (
    raw: Record<string, unknown>,
    upstreamId: string,
  ) => Partial<ModelCapabilities> | undefined;
  /** Only enable for providers that reliably forward OpenAI-style tools. */
  familyToolInference?: boolean;
};

type TimeoutKind = "connect" | "ttfb" | "idle" | "total" | null;

type RequestDeadline = {
  signal: AbortSignal;
  readonly timeoutKind: TimeoutKind;
  readonly cancelledByClient: boolean;
  clearConnect(): void;
  clearTtfb(): void;
  startIdle(ms: number): void;
  touchIdle(): void;
  setTotalOnly(): void;
  dispose(): void;
};

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isFinite(date)) {
    const diff = Math.ceil((date - Date.now()) / 1000);
    return diff > 0 ? diff : undefined;
  }
  return undefined;
}

function isConnectionError(e: unknown): boolean {
  const raw = `${e instanceof Error ? e.message : String(e)} ${
    e instanceof Error && e.cause instanceof Error ? e.cause.message : ""
  }`;
  return /ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|UND_ERR|socket hang up|fetch failed|network|connection reset/i.test(
    raw,
  );
}

function normalizeOutgoingMessages(
  request: ChatCompletionRequest,
): ChatCompletionRequest {
  return {
    ...request,
    messages: request.messages.map((message) => ({
      ...message,
      ...(message.tool_calls
        ? {
            tool_calls: message.tool_calls.map((call) => ({
              ...call,
              function: {
                ...call.function,
                arguments:
                  typeof call.function.arguments === "string"
                    ? call.function.arguments
                    : JSON.stringify(call.function.arguments ?? {}),
              },
            })),
          }
        : {}),
    })),
  };
}

/**
 * Shared OpenAI-compatible HTTP client used by OmniRoute, FreeLLMAPI, Groq and
 * any future compatible backend. It owns timeouts, response normalization and
 * upstream error classification so the gateway can make failover decisions.
 */
export class OpenAICompatibleAdapter implements InferenceAdapter {
  readonly type: BackendType;
  readonly name: string;
  private baseUrl: string;
  private apiKey: string;
  private defaultTimeoutMs: number;
  private modelsQuery?: string;
  private extractProvider?: (headers: Headers) => string | undefined;
  private extractActualModel: (
    body: Record<string, unknown>,
    headers: Headers,
    requested: string,
  ) => string;
  private capabilitiesHint?: (
    raw: Record<string, unknown>,
    upstreamId: string,
  ) => Partial<ModelCapabilities> | undefined;
  private familyToolInference: boolean;

  constructor(opts: CompatibleAdapterOptions) {
    this.type = opts.type;
    this.name = opts.name;
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.apiKey = opts.apiKey;
    this.defaultTimeoutMs = opts.defaultTimeoutMs ?? 120_000;
    this.modelsQuery = opts.modelsQuery;
    this.extractProvider = opts.extractProvider;
    this.extractActualModel =
      opts.extractActualModel ??
      ((body, _h, requested) =>
        typeof body.model === "string" ? body.model : requested);
    this.capabilitiesHint = opts.capabilitiesHint;
    this.familyToolInference = opts.familyToolInference ?? false;
  }

  private headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }

  async healthCheck(): Promise<AdapterHealth> {
    const started = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        method: "GET",
        headers: this.headers(),
        signal: AbortSignal.timeout(
          Math.min(8_000, getEnv().GATEWAY_CONNECT_TIMEOUT_MS),
        ),
      });
      const latencyMs = Date.now() - started;
      if (!res.ok) {
        return {
          healthy: false,
          latencyMs,
          message: `Upstream health check returned HTTP ${res.status}`,
          checkedAt: new Date(),
        };
      }
      // Drain without buffering the whole catalogue.
      await res.body?.cancel().catch(() => undefined);
      return { healthy: true, latencyMs, checkedAt: new Date() };
    } catch (e) {
      return {
        healthy: false,
        latencyMs: Date.now() - started,
        message: `Upstream health check failed: ${
          e instanceof Error ? e.name : "unknown error"
        }`,
        checkedAt: new Date(),
      };
    }
  }

  async listModels(): Promise<DiscoveredModel[]> {
    const modelsPath = this.modelsQuery
      ? `${this.baseUrl}/models?${this.modelsQuery.replace(/^\?/, "")}`
      : `${this.baseUrl}/models`;
    const res = await this.fetchJson(modelsPath, { method: "GET" });
    const data = (res as { data?: unknown[] }).data;
    if (!Array.isArray(data)) return [];

    return data
      .map((raw) => {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        const ownedBy = String(
          item.owned_by ?? item.provider ?? item.platform ?? "unknown",
        );
        const context =
          typeof item.context_length === "number"
            ? item.context_length
            : typeof item.context_window === "number"
              ? item.context_window
              : undefined;

        const executionStatus = item.execution_status as string | undefined;
        // Never advertise exhausted / needsKey / rate-limited slots in Mabdaa UI.
        const blockedStatus =
          executionStatus === "exhausted" ||
          executionStatus === "needsKey" ||
          executionStatus === "rate_limited" ||
          executionStatus === "error";
        const available =
          !blockedStatus &&
          (executionStatus === undefined ||
            executionStatus === "ready" ||
            item.available === true) &&
          item.available !== false;

        const hint = this.capabilitiesHint?.(item, id);
        const capabilities = inferCapabilities({
          backend: this.type,
          upstreamId: id,
          raw: item,
          hint,
          familyToolInference: this.familyToolInference,
        });

        return {
          upstreamId: id,
          displayName: String(item.name ?? id),
          provider: ownedBy,
          capabilities,
          contextLimit: context,
          available,
          metadata: {
            execution_status: executionStatus,
            raw_owned_by: ownedBy,
            supported_parameters: item.supported_parameters,
          },
        };
      })
      .filter((m) => m.available && Boolean(m.upstreamId));
  }

  async chatCompletion(
    request: ChatCompletionRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<ChatCompletionResponse> {
    const deadline = this.createDeadline(
      options?.signal,
      options?.timeoutMs ?? this.defaultTimeoutMs,
      "total",
    );

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          ...normalizeOutgoingMessages(request),
          stream: false,
        }),
        signal: deadline.signal,
      });

      if (!res.ok) throw await this.toGatewayError(res);
      deadline.clearConnect();
      deadline.setTotalOnly();

      const body = (await res.json()) as Record<string, unknown>;
      return this.normalizeResponse(body, res.headers, request.model);
    } catch (e) {
      throw this.mapThrown(e, deadline);
    } finally {
      deadline.dispose();
    }
  }

  async *streamChatCompletion(
    request: ChatCompletionRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const env = getEnv();
    const deadline = this.createDeadline(
      options?.signal,
      options?.timeoutMs ?? this.defaultTimeoutMs,
      "ttfb",
    );
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          ...this.headers(),
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          ...normalizeOutgoingMessages(request),
          stream: true,
        }),
        signal: deadline.signal,
      });

      if (!res.ok) throw await this.toGatewayError(res);
      if (!res.body) {
        throw new GatewayError("Upstream returned an empty stream", 502, "server_error", true);
      }

      deadline.clearConnect();
      deadline.startIdle(env.GATEWAY_STREAM_IDLE_TIMEOUT_MS);

      reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let firstChunkSeen = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        deadline.touchIdle();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(":")) continue;
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") return;
          try {
            const normalized = normalizeStreamChunk(JSON.parse(data));
            if (!normalized) continue;
            if (!firstChunkSeen) {
              firstChunkSeen = true;
              deadline.clearTtfb();
            }
            yield normalized;
          } catch {
            // Ignore malformed data comments, but never hide a structured
            // upstream error frame.
            try {
              const parsed = JSON.parse(data) as {
                error?: { message?: string };
              };
              if (parsed.error) {
                throw new GatewayError(
                  parsed.error.message ?? "Upstream stream error",
                  502,
                  "server_error",
                  true,
                );
              }
            } catch (inner) {
              if (inner instanceof GatewayError) throw inner;
            }
          }
        }
      }
    } catch (e) {
      throw this.mapThrown(e, deadline);
    } finally {
      deadline.dispose();
      await reader?.cancel().catch(() => undefined);
    }
  }

  private normalizeResponse(
    body: Record<string, unknown>,
    headers: Headers,
    requested: string,
  ): ChatCompletionResponse {
    const actualModel = this.extractActualModel(body, headers, requested);
    const provider = this.extractProvider?.(headers);
    const rawChoices = Array.isArray(body.choices) ? body.choices : [];

    if (rawChoices.length === 0) {
      throw new GatewayError(
        "Upstream returned no completion choices",
        502,
        "server_error",
        true,
      );
    }

    const choices = rawChoices.map((raw, index) => {
      const choice = (raw ?? {}) as Record<string, unknown>;
      const message = normalizeAssistantMessage(choice.message, choice.finish_reason);
      return {
        index: typeof choice.index === "number" ? choice.index : index,
        message,
        finish_reason: normalizeFinishReason(
          choice.finish_reason,
          Boolean(message.tool_calls?.length),
        ),
      };
    });

    return {
      id: typeof body.id === "string" ? body.id : `chatcmpl_${Date.now()}`,
      object: "chat.completion",
      created:
        typeof body.created === "number"
          ? body.created
          : Math.floor(Date.now() / 1000),
      model: actualModel,
      choices,
      ...(body.usage && typeof body.usage === "object"
        ? { usage: body.usage as ChatCompletionResponse["usage"] }
        : {}),
      mabdaa: {
        request_id: String(body.id ?? ""),
        backend: this.type,
        provider,
        actual_model: actualModel,
        requested_model: requested,
      },
    };
  }

  private mapThrown(e: unknown, deadline: RequestDeadline): GatewayError {
    if (e instanceof GatewayError) return e;
    if (deadline.cancelledByClient) {
      return new GatewayError(
        "Request cancelled by client",
        499,
        "cancelled",
        false,
      );
    }
    if (deadline.timeoutKind || (e instanceof Error && e.name === "AbortError")) {
      const kind = deadline.timeoutKind ?? "total";
      return new GatewayError(
        kind === "idle"
          ? "Upstream stream stalled"
          : kind === "connect"
            ? "Could not connect to upstream provider"
            : "Upstream provider timed out",
        504,
        "timeout",
        true,
        { retryAfterSeconds: undefined, timeoutKind: kind },
      );
    }
    if (isConnectionError(e)) {
      return new GatewayError(
        "Upstream connection failed",
        502,
        "unavailable",
        true,
      );
    }
    return new GatewayError(
      e instanceof Error ? e.message : "Upstream request failed",
      502,
      "unavailable",
      true,
    );
  }

  private createDeadline(
    externalSignal: AbortSignal | undefined,
    timeoutMs: number,
    initialStage: "total" | "ttfb",
  ): RequestDeadline {
    const controller = new AbortController();
    const env = getEnv();
    const totalMs = Math.max(1, Math.min(timeoutMs, env.GATEWAY_TOTAL_TIMEOUT_MS));
    const connectMs = Math.max(1, Math.min(env.GATEWAY_CONNECT_TIMEOUT_MS, totalMs));
    const ttfbMs = Math.max(1, Math.min(env.GATEWAY_TTFB_TIMEOUT_MS, totalMs));
    const idleMs = Math.max(1, env.GATEWAY_STREAM_IDLE_TIMEOUT_MS);

    let timeoutKind: TimeoutKind = null;
    let cancelledByClient = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const abort = (kind: TimeoutKind) => {
      if (!timeoutKind) timeoutKind = kind;
      if (!controller.signal.aborted) controller.abort();
    };

    const totalTimer = setTimeout(() => abort("total"), totalMs);
    let connectTimer: ReturnType<typeof setTimeout> | null = setTimeout(
      () => abort("connect"),
      connectMs,
    );
    let ttfbTimer: ReturnType<typeof setTimeout> | null =
      initialStage === "ttfb" ? setTimeout(() => abort("ttfb"), ttfbMs) : null;

    const clearConnect = () => {
      if (connectTimer) clearTimeout(connectTimer);
      connectTimer = null;
    };
    const clearTtfb = () => {
      if (ttfbTimer) clearTimeout(ttfbTimer);
      ttfbTimer = null;
    };
    const armIdle = (ms: number) => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => abort("idle"), Math.max(1, ms));
    };

    const onExternalAbort = () => {
      cancelledByClient = true;
      if (!controller.signal.aborted) controller.abort();
    };
    externalSignal?.addEventListener("abort", onExternalAbort);
    if (externalSignal?.aborted) onExternalAbort();

    return {
      signal: controller.signal,
      get timeoutKind() {
        return timeoutKind;
      },
      get cancelledByClient() {
        return cancelledByClient;
      },
      clearConnect,
      clearTtfb,
      startIdle: armIdle,
      touchIdle: () => armIdle(idleMs),
      setTotalOnly: () => {
        clearConnect();
        clearTtfb();
      },
      dispose: () => {
        clearTimeout(totalTimer);
        clearConnect();
        clearTtfb();
        if (idleTimer) clearTimeout(idleTimer);
        externalSignal?.removeEventListener("abort", onExternalAbort);
      },
    };
  }

  private async fetchJson(
    url: string,
    init: RequestInit,
  ): Promise<unknown> {
    const res = await fetch(url, {
      ...init,
      headers: { ...this.headers(), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw await this.toGatewayError(res);
    return res.json();
  }

  private async toGatewayError(res: Response): Promise<GatewayError> {
    let message = `Upstream error ${res.status}`;
    let details: unknown;
    let upstreamCode: string | undefined;
    try {
      const body = await res.json();
      details = body;
      const err = (body as { error?: { message?: string; code?: string } }).error;
      if (err?.message) message = err.message;
      if (err?.code) upstreamCode = err.code;
    } catch {
      try {
        message = await res.text();
      } catch {
        /* ignore */
      }
    }

    const status = res.status;
    const retryAfterSeconds = parseRetryAfter(res.headers.get("retry-after"));
    const meta = {
      upstreamStatus: status,
      upstreamCode,
      retryAfterSeconds,
      param: null as string | null,
      code: undefined as string | undefined,
    };

    if (status === 401 || status === 403) {
      // This is the upstream rejecting Mabdaa's server-side credentials, never
      // the caller's Mabdaa key. Treat it as a backend availability failure so
      // Auto fails over and the public error can never masquerade as a bad
      // customer API key. The upstream envelope stays out of public errors.
      return new GatewayError(
        "Upstream provider rejected its configured credentials",
        502,
        "unavailable",
        true,
        { ...meta, upstreamAuth: true },
      );
    }
    if (status === 400 || status === 422) {
      const toolRejection =
        /tool|function[ _-]?call/i.test(message) ||
        /tool|function[ _-]?call/i.test(upstreamCode ?? "");
      if (toolRejection) {
        return new GatewayError(
          "The selected model does not support tool calling.",
          400,
          "invalid_request",
          false,
          {
            ...meta,
            param: "tools",
            code: "unsupported_feature",
          },
        );
      }
      return new GatewayError(message, status, "invalid_request", false, meta);
    }
    if (status === 404) {
      return new GatewayError(message, status, "not_found", false, meta);
    }
    if (status === 408) {
      return new GatewayError(message, 504, "timeout", true, meta);
    }
    if (status === 429) {
      return new GatewayError(message, 429, "rate_limit", true, {
        ...meta,
        code: "upstream_rate_limited",
      });
    }
    if (status >= 500) {
      return new GatewayError(message, status, "server_error", true, meta);
    }
    return new GatewayError(message, status, "unknown", false, meta);
  }
}
