import { randomUUID } from "crypto";
import { getAdapters, getAdapter } from "./adapters";
import { isCircuitOpen, recordFailure, recordSuccess } from "./circuit";
import {
  resolveModel,
  findAlternateBackendMapping,
  type CanonicalModel,
} from "./models";
import {
  checkAndReserveRequest,
  consumeQuota,
  assertQuotaAllowed,
} from "./quota";
import { recordUsage, recordProviderEvent } from "./usage";
import {
  GatewayError,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type GatewayAuthContext,
  type GatewayResultMeta,
  type StreamChunk,
  type InferenceAdapter,
  type BackendType,
} from "./types";

export * from "./types";
export * from "./models";
export { getAdapters, getAdapter } from "./adapters";
export { getCircuitSnapshot } from "./circuit";
export { getUserQuotaSummary, checkAndReserveRequest } from "./quota";
export { getUsageForUser, aggregateUsage } from "./usage";

async function selectAdaptersForModel(
  model: CanonicalModel,
): Promise<{ adapters: InferenceAdapter[]; fallbackModel: CanonicalModel | null }> {
  // Prefer OmniRoute whenever the requested mapping is OmniRoute, or when an
  // alternate OmniRoute mapping exists for the same upstream model ID.
  const primary = getAdapter(model.routingBackend);
  const ordered: InferenceAdapter[] = [];
  let fallbackModel: CanonicalModel | null = null;

  if (primary && !isCircuitOpen(primary.type) && primary.type !== "test") {
    ordered.push(primary);
  }

  // Eligible failover: only the same upstream model ID on another real backend.
  // Never silent Test fallback. Never substitute a different model family.
  const alt = await findAlternateBackendMapping(model);
  if (alt) {
    const altAdapter = getAdapter(alt.routingBackend);
    if (
      altAdapter &&
      altAdapter.type !== "test" &&
      !isCircuitOpen(altAdapter.type) &&
      !ordered.some((o) => o.type === altAdapter.type)
    ) {
      // Prefer OmniRoute as first hop when the alternate is OmniRoute
      if (alt.routingBackend === "omniroute") {
        ordered.unshift(altAdapter);
        fallbackModel = model; // primary was non-omni; keep original for second try
      } else {
        ordered.push(altAdapter);
        fallbackModel = alt;
      }
    }
  }

  if (ordered.length === 0 && primary && primary.type !== "test") {
    ordered.push(primary);
  }

  return { adapters: ordered, fallbackModel };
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

function isRetryable(err: unknown): boolean {
  if (err instanceof GatewayError) return err.retryable;
  return false;
}

export async function gatewayChatCompletion(params: {
  auth: GatewayAuthContext;
  request: ChatCompletionRequest;
  conversationId?: string | null;
  signal?: AbortSignal;
}): Promise<ChatCompletionResponse> {
  const requestId = randomUUID();
  const started = Date.now();

  // Model restrictions on API keys
  if (
    params.auth.allowedModels &&
    params.auth.allowedModels.length > 0 &&
    !params.auth.allowedModels.includes("*") &&
    !params.auth.allowedModels.includes(params.request.model)
  ) {
    throw new GatewayError(
      "Model not permitted for this API key",
      403,
      "auth",
      false,
    );
  }

  const model = await resolveModel(params.request.model);
  if (!model) {
    throw new GatewayError(
      `Model not found or unavailable: ${params.request.model}`,
      404,
      "not_found",
      false,
    );
  }

  const quota = await checkAndReserveRequest(params.auth.userId);
  assertQuotaAllowed(quota);

  const { adapters, fallbackModel } = await selectAdaptersForModel(model);
  if (adapters.length === 0) {
    throw new GatewayError(
      "No inference backends available for this model",
      503,
      "unavailable",
      true,
    );
  }

  let lastError: unknown;
  for (let i = 0; i < adapters.length; i++) {
    const adapter = adapters[i]!;
    const routeModel =
      adapter.type === model.routingBackend
        ? model
        : fallbackModel && fallbackModel.routingBackend === adapter.type
          ? fallbackModel
          : model;
    try {
      const upstream = toUpstreamRequest(params.request, routeModel);
      const response = await adapter.chatCompletion(upstream, {
        signal: params.signal,
      });

      recordSuccess(adapter.type);
      const actualModel =
        response.mabdaa?.actual_model ?? response.model ?? routeModel.canonicalId;

      const meta: GatewayResultMeta = {
        requestId,
        backend: adapter.type,
        provider: response.mabdaa?.provider,
        requestedModel: model.canonicalId,
        actualModel,
        durationMs: Date.now() - started,
        usage: response.usage,
      };

      await recordUsage({
        auth: params.auth,
        meta,
        conversationId: params.conversationId,
        status: "success",
        usage: response.usage,
      });
      await consumeQuota(params.auth.userId, response.usage?.total_tokens ?? 0);
      await recordProviderEvent({
        backend: adapter.type,
        eventType: "completion_success",
        latencyMs: meta.durationMs,
      });

      return {
        ...response,
        model: model.canonicalId,
        mabdaa: {
          request_id: requestId,
          backend: adapter.type,
          provider: response.mabdaa?.provider,
          actual_model: actualModel,
          requested_model: model.canonicalId,
          ...(adapter.type !== model.routingBackend
            ? { fallback_backend: adapter.type }
            : {}),
        },
      };
    } catch (err) {
      lastError = err;
      recordFailure(adapter.type);
      await recordProviderEvent({
        backend: adapter.type,
        eventType: "completion_error",
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
      });

      if (!isRetryable(err) || i === adapters.length - 1) {
        break;
      }
    }
  }

  const meta: GatewayResultMeta = {
    requestId,
    backend: (adapters[0]?.type ?? "omniroute") as BackendType,
    requestedModel: model.canonicalId,
    actualModel: model.canonicalId,
    durationMs: Date.now() - started,
  };

  const category =
    lastError instanceof GatewayError ? lastError.category : "unknown";
  await recordUsage({
    auth: params.auth,
    meta,
    conversationId: params.conversationId,
    status: category === "quota" ? "quota_exceeded" : "error",
    errorCategory: category,
    errorMessage: lastError instanceof Error ? lastError.message : String(lastError),
  });

  if (lastError instanceof GatewayError) throw lastError;
  throw new GatewayError(
    lastError instanceof Error ? lastError.message : "Inference failed",
    502,
    "server_error",
    true,
  );
}

/**
 * Streaming path: backend selection completes before any content is forwarded.
 * Once content has been sent, we do not switch providers (avoids duplicate output / bad billing).
 */
export async function* gatewayStreamChatCompletion(params: {
  auth: GatewayAuthContext;
  request: ChatCompletionRequest;
  conversationId?: string | null;
  signal?: AbortSignal;
}): AsyncGenerator<StreamChunk, GatewayResultMeta, unknown> {
  const requestId = randomUUID();
  const started = Date.now();

  if (
    params.auth.allowedModels &&
    params.auth.allowedModels.length > 0 &&
    !params.auth.allowedModels.includes("*") &&
    !params.auth.allowedModels.includes(params.request.model)
  ) {
    throw new GatewayError(
      "Model not permitted for this API key",
      403,
      "auth",
      false,
    );
  }

  const model = await resolveModel(params.request.model);
  if (!model) {
    throw new GatewayError(
      `Model not found or unavailable: ${params.request.model}`,
      404,
      "not_found",
      false,
    );
  }

  const quota = await checkAndReserveRequest(params.auth.userId);
  assertQuotaAllowed(quota);

  const { adapters, fallbackModel } = await selectAdaptersForModel(model);
  if (adapters.length === 0) {
    throw new GatewayError(
      "No inference backends available for this model",
      503,
      "unavailable",
      true,
    );
  }

  let selected: InferenceAdapter | null = null;
  let selectedModel: CanonicalModel = model;
  let lastError: unknown;

  // Select a healthy adapter BEFORE streaming any content
  for (const adapter of adapters) {
    try {
      const health = await adapter.healthCheck();
      if (!health.healthy && adapters.length > 1) {
        recordFailure(adapter.type);
        continue;
      }
      selected = adapter;
      selectedModel =
        adapter.type === model.routingBackend
          ? model
          : fallbackModel && fallbackModel.routingBackend === adapter.type
            ? fallbackModel
            : model;
      break;
    } catch (err) {
      lastError = err;
      recordFailure(adapter.type);
    }
  }

  if (!selected) {
    throw (
      lastError instanceof GatewayError
        ? lastError
        : new GatewayError("No healthy backend", 503, "unavailable", true)
    );
  }

  const upstream = toUpstreamRequest(params.request, selectedModel);
  let usage = undefined;
  let actualModel = model.upstreamModelId;
  let contentStarted = false;

  try {
    for await (const chunk of selected.streamChatCompletion(upstream, {
      signal: params.signal,
    })) {
      contentStarted = true;
      if (chunk.model) actualModel = chunk.model;
      if (chunk.usage) usage = chunk.usage;
      yield {
        ...chunk,
        model: model.canonicalId,
      };
    }
    recordSuccess(selected.type);
  } catch (err) {
    if (!contentStarted && isRetryable(err)) {
      // Could try next adapter only if no content sent — but we already selected.
      // Policy: do not restart after content. If nothing sent, rethrow for caller.
      recordFailure(selected.type);
    } else {
      recordFailure(selected.type);
    }

    const meta: GatewayResultMeta = {
      requestId,
      backend: selected.type,
      requestedModel: model.canonicalId,
      actualModel,
      durationMs: Date.now() - started,
    };
    await recordUsage({
      auth: params.auth,
      meta,
      conversationId: params.conversationId,
      status: "error",
      errorCategory: err instanceof GatewayError ? err.category : "unknown",
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }

  const meta: GatewayResultMeta = {
    requestId,
    backend: selected.type,
    requestedModel: model.canonicalId,
    actualModel,
    durationMs: Date.now() - started,
    usage,
  };

  await recordUsage({
    auth: params.auth,
    meta,
    conversationId: params.conversationId,
    status: "success",
    usage,
  });
  await consumeQuota(params.auth.userId, usage?.total_tokens ?? 0);
  await recordProviderEvent({
    backend: selected.type,
    eventType: "stream_success",
    latencyMs: meta.durationMs,
  });

  return meta;
}

export function toOpenAIError(err: unknown) {
  if (err instanceof GatewayError) {
    return {
      status: err.status,
      body: {
        error: {
          message: err.message,
          type: err.category,
          code: err.category,
          param: null,
        },
      },
    };
  }
  return {
    status: 500,
    body: {
      error: {
        message: "Internal server error",
        type: "server_error",
        code: "server_error",
        param: null,
      },
    },
  };
}
