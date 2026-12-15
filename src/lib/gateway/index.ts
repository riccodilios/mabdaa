import { randomUUID } from "crypto";
import { getEnv } from "@/lib/env";
import { recordFailure, recordSuccess } from "./circuit";
import { modelKey, recordModelFailure, recordModelSuccess } from "./model-health";
import {
  resolveModel,
  type CanonicalModel,
} from "./models";
import { consumeQuota } from "./quota";
import { recordUsage, recordProviderEvent } from "./usage";
import {
  GatewayError,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type GatewayAuthContext,
  type GatewayResultMeta,
  type StreamChunk,
  type BackendType,
} from "./types";
import { normalizePublicError, toOpenAIError as normalizeOpenAIError } from "./errors";
import {
  validateCapabilitiesForModel,
  validateToolRequestShape,
} from "./tools";
import {
  buildRouteCandidates,
  isAutoModel,
  type RouteCandidate,
} from "./routing";

export * from "./types";
export * from "./models";
export * from "./errors";
export { getAdapters, getAdapter } from "./adapters";
export { getCircuitSnapshot, probeBackend } from "./circuit";
export { getUserQuotaSummary, checkAndReserveRequest } from "./quota";
export { getUsageForUser, aggregateUsage } from "./usage";
export { buildRouteCandidates, isAutoModel } from "./routing";
export {
  chatCompletionBodySchema,
  messageSchema,
  toolSchema,
  toolChoiceSchema,
} from "./tools";

function checkAllowedModel(
  auth: GatewayAuthContext,
  requestedModel: string,
): void {
  if (
    auth.allowedModels &&
    auth.allowedModels.length > 0 &&
    !auth.allowedModels.includes("*") &&
    !auth.allowedModels.includes(requestedModel) &&
    !(isAutoModel(requestedModel) && auth.allowedModels.includes("mabdaa/auto"))
  ) {
    throw new GatewayError(
      "Model not permitted for this API key",
      403,
      "auth",
      false,
      { code: "permission_denied", param: "model" },
    );
  }
}

function toUpstreamRequest(
  request: ChatCompletionRequest,
  model: CanonicalModel,
): ChatCompletionRequest {
  return {
    ...request,
    model: model.upstreamModelId,
  };
}

/**
 * A credential rejection from inside the inference loop is always the upstream
 * provider rejecting Mabdaa's server-side configuration — customer key auth
 * already happened before the gateway runs.
 */
function isUpstreamCredentialFailure(err: unknown): boolean {
  if (!(err instanceof GatewayError)) return false;
  if (err.category === "auth") return true;
  const details = err.details as { upstreamAuth?: unknown } | undefined;
  return details?.upstreamAuth === true;
}

/**
 * Retry only failures that another provider could plausibly fix. Invalid
 * requests and unsupported models never fan out. Upstream credential failures
 * are backend failures and must fail over.
 */
function isRetryableFailure(err: unknown, auto: boolean): boolean {
  if (!(err instanceof GatewayError)) return true;
  if (err.streamStarted) return false;
  if (err.category === "cancelled") return false;
  if (err.category === "auth") return true;
  if (err.category === "invalid_request") return false;
  if (err.category === "quota") return false;
  if (err.retryable) return true;
  // An Auto-selected upstream model that vanished can be replaced by another
  // provider; an explicit model request is never substituted.
  if (auto && err.category === "not_found") return true;
  return false;
}

function isInfrastructureFailure(err: unknown): boolean {
  if (!(err instanceof GatewayError)) return true;
  return (
    err.category === "auth" ||
    err.category === "timeout" ||
    err.category === "unavailable" ||
    err.category === "server_error" ||
    err.category === "rate_limit"
  );
}

function finalGatewayError(
  lastError: unknown,
  context: { auto: boolean; attempts: number; started: number },
): GatewayError {
  if (
    lastError instanceof GatewayError &&
    (lastError.category === "invalid_request" ||
      // An explicit model that does not exist is a real 404 for the caller.
      // For Auto the customer asked for "any working model", so a pool whose
      // last member vanished is an availability failure, not a bad request —
      // otherwise a broken upstream model name leaks through as the answer to
      // a request the caller never named. Upstream credential failures (auth)
      // and legacy quota errors are never forwarded as customer errors.
      (lastError.category === "not_found" && !context.auto))
  ) {
    return lastError;
  }

  // Every candidate throttled us: keep the upstream retry hint instead of
  // collapsing to a generic 502. This is still not the customer's own quota.
  if (lastError instanceof GatewayError && lastError.category === "rate_limit") {
    const upstreamRetryAfter =
      typeof (lastError.details as { retryAfterSeconds?: unknown } | undefined)
        ?.retryAfterSeconds === "number"
        ? (lastError.details as { retryAfterSeconds: number }).retryAfterSeconds
        : undefined;
    return new GatewayError(
      "All eligible upstream providers are rate limited. Please retry later.",
      429,
      "rate_limit",
      false,
      {
        code: "upstream_rate_limited",
        retryAfterSeconds: upstreamRetryAfter ?? 30,
        attempts: context.attempts,
        durationMs: Date.now() - context.started,
        cause:
          lastError instanceof Error ? lastError.message.slice(0, 300) : undefined,
      },
    );
  }

  // Auto exhausted its pool with models that no longer exist upstream. This is
  // an availability failure (502), never the caller's 404.
  if (context.auto && lastError instanceof GatewayError && lastError.category === "not_found") {
    return new GatewayError(
      "No eligible upstream model could serve this request. Please retry.",
      502,
      "unavailable",
      false,
      {
        code: "provider_unavailable",
        attempts: context.attempts,
        durationMs: Date.now() - context.started,
        cause:
          lastError instanceof Error ? lastError.message.slice(0, 300) : undefined,
      },
    );
  }

  const timedOut =
    lastError instanceof GatewayError && lastError.category === "timeout";
  const category = timedOut ? "timeout" : "unavailable";
  const status = timedOut ? 504 : 502;
  const message = timedOut
    ? "All eligible upstream providers timed out. Please retry."
    : context.auto
      ? "All eligible upstream providers failed. Please retry."
      : "The upstream provider could not complete the request. Please retry.";

  return new GatewayError(message, status, category, false, {
    code: timedOut ? "upstream_timeout" : "provider_unavailable",
    attempts: context.attempts,
    durationMs: Date.now() - context.started,
    cause:
      lastError instanceof Error ? lastError.message.slice(0, 300) : undefined,
  });
}

async function safeRecordUsage(
  ...args: Parameters<typeof recordUsage>
): Promise<void> {
  try {
    await recordUsage(...args);
  } catch {
    // Usage accounting must never break a successful completion.
  }
}

async function safeProviderEvent(
  ...args: Parameters<typeof recordProviderEvent>
): Promise<void> {
  try {
    await recordProviderEvent(...args);
  } catch {
    // Diagnostics must never break a completion.
  }
}

async function resolveRequestModel(request: ChatCompletionRequest) {
  const auto = isAutoModel(request.model);
  const model = await resolveModel(request.model);
  if (!model) {
    if (auto) {
      throw new GatewayError(
        "No inference backends are currently available",
        503,
        "unavailable",
        false,
      );
    }
    throw new GatewayError(
      `Model not found or unavailable: ${request.model}`,
      404,
      "not_found",
      false,
      { param: "model", code: "model_not_found" },
    );
  }
  return { auto, model };
}

async function prepareRoute(params: {
  auth: GatewayAuthContext;
  request: ChatCompletionRequest;
}): Promise<{
  auto: boolean;
  model: CanonicalModel;
  requestedModel: string;
  candidates: RouteCandidate[];
}> {
  validateToolRequestShape(params.request);
  checkAllowedModel(params.auth, params.request.model);

  const { auto, model } = await resolveRequestModel(params.request);
  if (!auto) validateCapabilitiesForModel(model, params.request);

  // No customer quota/credit gate: Mabdaa records usage stats only.
  const candidates = await buildRouteCandidates({
    model,
    request: params.request,
    auto,
  });

  if (candidates.length === 0) {
    if (auto && params.request.tools?.length) {
      throw new GatewayError(
        "No available model supports tool calling.",
        400,
        "invalid_request",
        false,
        { param: "tools", code: "unsupported_feature" },
      );
    }
    if (auto) {
      throw new GatewayError(
        "No inference backends are currently available",
        502,
        "unavailable",
        true,
        { code: "provider_unavailable" },
      );
    }
    throw new GatewayError(
      "No inference backends are available for this model",
      503,
      "unavailable",
      true,
      { code: "provider_unavailable" },
    );
  }

  return {
    auto,
    model,
    requestedModel: auto ? "mabdaa/auto" : model.canonicalId,
    candidates,
  };
}

export async function gatewayChatCompletion(params: {
  auth: GatewayAuthContext;
  request: ChatCompletionRequest;
  conversationId?: string | null;
  signal?: AbortSignal;
  /** Reuse the HTTP request id so headers and error bodies always agree. */
  requestId?: string;
}): Promise<ChatCompletionResponse> {
  const requestId = params.requestId ?? randomUUID();
  const started = Date.now();
  const env = getEnv();
  const deadline = started + env.GATEWAY_TOTAL_TIMEOUT_MS;

  const { auto, model, requestedModel, candidates } = await prepareRoute({
    auth: params.auth,
    request: params.request,
  });

  let lastError: unknown;
  let attempts = 0;
  const skippedBackends = new Set<BackendType>();
  const maxAttempts = Math.max(1, env.GATEWAY_MAX_ATTEMPTS);

  for (let i = 0; i < candidates.length; i++) {
    if (attempts >= maxAttempts) break;
    const candidate = candidates[i]!;
    if (skippedBackends.has(candidate.adapter.type)) continue;
    if (attempts > 0 && Date.now() >= deadline) {
      lastError = new GatewayError(
        "Gateway request budget exhausted",
        504,
        "timeout",
        false,
      );
      break;
    }
    attempts += 1;
    const remaining = Math.max(500, deadline - Date.now());

    try {
      const upstream = toUpstreamRequest(params.request, candidate.model);
      const response = await candidate.adapter.chatCompletion(upstream, {
        signal: params.signal,
        timeoutMs: remaining,
      });

      recordSuccess(candidate.adapter.type);
      recordModelSuccess(
        modelKey(candidate.adapter.type, candidate.model.upstreamModelId),
      );
      const actualModel =
        response.mabdaa?.actual_model ??
        response.model ??
        candidate.model.upstreamModelId;

      const meta: GatewayResultMeta = {
        requestId,
        backend: candidate.adapter.type,
        provider: response.mabdaa?.provider,
        requestedModel,
        actualModel,
        durationMs: Date.now() - started,
        usage: response.usage,
        attempts,
      };

      await safeRecordUsage({
        auth: params.auth,
        meta,
        conversationId: params.conversationId ?? null,
        status: "success",
        usage: response.usage,
      });
      await consumeQuota(params.auth.userId, response.usage?.total_tokens ?? 0).catch(
        () => undefined,
      );
      await safeProviderEvent({
        backend: candidate.adapter.type,
        eventType: i === 0 ? "completion_success" : "completion_success_failover",
        latencyMs: meta.durationMs,
        metadata: { attempts, model: candidate.model.canonicalId, request_id: requestId },
      });

      return {
        ...response,
        model: requestedModel,
        mabdaa: {
          request_id: requestId,
          backend: candidate.adapter.type,
          provider: response.mabdaa?.provider,
          actual_model: actualModel,
          requested_model: requestedModel,
          attempts,
          ...(i > 0 ? { fallback_backend: candidate.adapter.type } : {}),
        },
      };
    } catch (err) {
      lastError = err;
      const credentialRejection = isUpstreamCredentialFailure(err);
      if (credentialRejection) {
        // A rejected server-side credential breaks every model on that
        // backend; skip the rest of its candidates for this request.
        skippedBackends.add(candidate.adapter.type);
      }

      if (isInfrastructureFailure(err)) {
        recordFailure(candidate.adapter.type, {
          status: err instanceof GatewayError ? err.status : 502,
          retryable: true,
          tripImmediately: credentialRejection,
        });
        recordModelFailure(
          modelKey(candidate.adapter.type, candidate.model.upstreamModelId),
        );
      } else if (
        err instanceof GatewayError &&
        (err.category === "not_found" || err.category === "rate_limit")
      ) {
        // A model that vanished upstream or is throttled should not lead the
        // next Auto plan either, even though the backend stays in rotation.
        recordModelFailure(
          modelKey(candidate.adapter.type, candidate.model.upstreamModelId),
        );
      }
      await safeProviderEvent({
        backend: candidate.adapter.type,
        eventType: i === 0 ? "completion_error" : "completion_error_failover",
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
        metadata: {
          attempts,
          model: candidate.model.canonicalId,
          request_id: requestId,
          category: err instanceof GatewayError ? err.category : "unknown",
        },
      });

      const hasNextCandidate = candidates
        .slice(i + 1)
        .some((c) => !skippedBackends.has(c.adapter.type));
      if (!isRetryableFailure(err, auto) || !hasNextCandidate) {
        break;
      }

      if (Date.now() >= deadline) {
        lastError = new GatewayError(
          "Gateway request budget exhausted",
          504,
          "timeout",
          false,
        );
        break;
      }
    }
  }

  const finalError = finalGatewayError(lastError, {
    auto,
    attempts,
    started,
  });

  await safeRecordUsage({
    auth: params.auth,
    meta: {
      requestId,
      backend: (candidates[0]?.adapter.type ?? model.routingBackend) as BackendType,
      requestedModel,
      actualModel: model.upstreamModelId,
      durationMs: Date.now() - started,
      attempts,
    },
    conversationId: params.conversationId ?? null,
    status: "error",
    errorCategory: finalError.category,
    errorMessage: finalError.message,
  });

  throw finalError;
}

type StreamState = {
  committed: boolean;
  buffer: StreamChunk[];
  usage?: StreamChunk["usage"];
  actualModel: string;
};

function chunkHasContent(chunk: StreamChunk): boolean {
  return chunk.choices.some((choice) => {
    const delta = choice.delta;
    return (
      (typeof delta.content === "string" && delta.content.length > 0) ||
      (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) ||
      (typeof delta.refusal === "string" && delta.refusal.length > 0) ||
      choice.finish_reason !== null
    );
  });
}

/**
 * Streaming path with failover before the first content chunk.
 *
 * The generator does not yield anything until it has either:
 *  - received a content-bearing chunk from an upstream (commit), or
 *  - exhausted candidates (throws a normalized GatewayError).
 *
 * That lets the HTTP route return a real error status before SSE headers are
 * sent. Once committed, a later failure is surfaced as a stream error and never
 * restarted against another provider (avoids duplicate output/billing).
 */
export async function* gatewayStreamChatCompletion(params: {
  auth: GatewayAuthContext;
  request: ChatCompletionRequest;
  conversationId?: string | null;
  signal?: AbortSignal;
  requestId?: string;
}): AsyncGenerator<StreamChunk, GatewayResultMeta, unknown> {
  const requestId = params.requestId ?? randomUUID();
  const started = Date.now();
  const env = getEnv();
  const deadline = started + env.GATEWAY_TOTAL_TIMEOUT_MS;

  const { auto, model, requestedModel, candidates } = await prepareRoute({
    auth: params.auth,
    request: { ...params.request, stream: true },
  });

  let lastError: unknown;
  let attempts = 0;
  const skippedBackends = new Set<BackendType>();
  const maxAttempts = Math.max(1, env.GATEWAY_MAX_ATTEMPTS);

  for (let i = 0; i < candidates.length; i++) {
    if (attempts >= maxAttempts) break;
    const candidate = candidates[i]!;
    if (skippedBackends.has(candidate.adapter.type)) continue;
    if (attempts > 0 && Date.now() >= deadline) {
      lastError = new GatewayError(
        "Gateway request budget exhausted",
        504,
        "timeout",
        false,
      );
      break;
    }
    attempts += 1;
    const remaining = Math.max(500, deadline - Date.now());
    const state: StreamState = {
      committed: false,
      buffer: [],
      actualModel: candidate.model.upstreamModelId,
    };

    const upstream = toUpstreamRequest(
      { ...params.request, stream: true },
      candidate.model,
    );
    const generator = candidate.adapter.streamChatCompletion(upstream, {
      signal: params.signal,
      timeoutMs: remaining,
    });

    try {
      while (true) {
        const next = await generator.next();
        if (next.done) break;
        const chunk = next.value;
        if (chunk.model) state.actualModel = chunk.model;
        if (chunk.usage) state.usage = chunk.usage;

        if (!state.committed) {
          state.buffer.push(chunk);
          if (chunkHasContent(chunk)) {
            state.committed = true;
            for (const buffered of state.buffer) {
              yield { ...buffered, model: requestedModel };
            }
            state.buffer = [];
          }
          continue;
        }

        yield { ...chunk, model: requestedModel };
      }

      if (!state.committed) {
        // A stream that ended without content is not a usable completion.
        throw new GatewayError(
          "Upstream stream ended before producing content",
          502,
          "server_error",
          true,
        );
      }

      recordSuccess(candidate.adapter.type);
      recordModelSuccess(
        modelKey(candidate.adapter.type, candidate.model.upstreamModelId),
      );
      const meta: GatewayResultMeta = {
        requestId,
        backend: candidate.adapter.type,
        requestedModel,
        actualModel: state.actualModel,
        durationMs: Date.now() - started,
        usage: state.usage,
        attempts,
      };

      await safeRecordUsage({
        auth: params.auth,
        meta,
        conversationId: params.conversationId ?? null,
        status: "success",
        usage: state.usage,
      });
      await consumeQuota(params.auth.userId, state.usage?.total_tokens ?? 0).catch(
        () => undefined,
      );
      await safeProviderEvent({
        backend: candidate.adapter.type,
        eventType:
          i === 0 ? "stream_success" : "stream_success_failover",
        latencyMs: meta.durationMs,
        metadata: { attempts, model: candidate.model.canonicalId, request_id: requestId },
      });

      return meta;
    } catch (err) {
      lastError = err;

      if (state.committed) {
        // Content already reached the client: never restart another provider.
        recordFailure(candidate.adapter.type, {
          status: err instanceof GatewayError ? err.status : 502,
          retryable: true,
          tripImmediately: isUpstreamCredentialFailure(err),
        });
        const interrupted = new GatewayError(
          "The upstream stream was interrupted after content was delivered.",
          err instanceof GatewayError && err.category === "timeout" ? 504 : 502,
          err instanceof GatewayError && err.category === "timeout"
            ? "timeout"
            : "server_error",
          false,
          { code: "stream_interrupted", request_id: requestId },
          true,
        );
        await safeRecordUsage({
          auth: params.auth,
          meta: {
            requestId,
            backend: candidate.adapter.type,
            requestedModel,
            actualModel: state.actualModel,
            durationMs: Date.now() - started,
            usage: state.usage,
            attempts,
          },
          conversationId: params.conversationId ?? null,
          status: "error",
          errorCategory: interrupted.category,
          errorMessage: interrupted.message,
        });
        await safeProviderEvent({
          backend: candidate.adapter.type,
          eventType: "stream_interrupted",
          error: err instanceof Error ? err.message : String(err),
          latencyMs: Date.now() - started,
          metadata: { attempts, request_id: requestId },
        });
        throw interrupted;
      }

      // Nothing has been sent to the client yet; failover is safe.
      state.buffer = [];
      const credentialRejection = isUpstreamCredentialFailure(err);
      if (credentialRejection) {
        skippedBackends.add(candidate.adapter.type);
      }
      if (isInfrastructureFailure(err)) {
        recordFailure(candidate.adapter.type, {
          status: err instanceof GatewayError ? err.status : 502,
          retryable: true,
          tripImmediately: credentialRejection,
        });
        recordModelFailure(
          modelKey(candidate.adapter.type, candidate.model.upstreamModelId),
        );
      } else if (
        err instanceof GatewayError &&
        (err.category === "not_found" || err.category === "rate_limit")
      ) {
        recordModelFailure(
          modelKey(candidate.adapter.type, candidate.model.upstreamModelId),
        );
      }
      await safeProviderEvent({
        backend: candidate.adapter.type,
        eventType: i === 0 ? "stream_error" : "stream_error_failover",
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
        metadata: {
          attempts,
          model: candidate.model.canonicalId,
          request_id: requestId,
        },
      });

      const hasNextCandidate = candidates
        .slice(i + 1)
        .some((c) => !skippedBackends.has(c.adapter.type));
      if (!isRetryableFailure(err, auto) || !hasNextCandidate) break;
      if (Date.now() >= deadline) {
        lastError = new GatewayError(
          "Gateway request budget exhausted",
          504,
          "timeout",
          false,
        );
        break;
      }
    } finally {
      await generator.return(undefined).catch(() => undefined);
    }
  }

  const finalError = finalGatewayError(lastError, {
    auto,
    attempts,
    started,
  });
  await safeRecordUsage({
    auth: params.auth,
    meta: {
      requestId,
      backend: (candidates[0]?.adapter.type ?? model.routingBackend) as BackendType,
      requestedModel,
      actualModel: model.upstreamModelId,
      durationMs: Date.now() - started,
      attempts,
    },
    conversationId: params.conversationId ?? null,
    status: "error",
    errorCategory: finalError.category,
    errorMessage: finalError.message,
  });
  throw finalError;
}

/** @deprecated Use normalizePublicError/errorResponse from ./errors. */
export function toOpenAIError(err: unknown) {
  return normalizeOpenAIError(err);
}

export { normalizePublicError };
