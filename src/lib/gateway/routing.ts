import { getEnv } from "@/lib/env";
import { getAdapter, getRealAdapters } from "./adapters";
import {
  findAlternateBackendMappings,
  listEnabledModels,
  listRoutableModels,
  type CanonicalModel,
} from "./models";
import { isCircuitOpen, maybeRecoverBackend } from "./circuit";
import { isModelCooling, modelKey } from "./model-health";
import {
  requestHasImages,
  requestHasTools,
} from "./tools";
import type { ChatCompletionRequest, InferenceAdapter } from "./types";

export type RouteCandidate = {
  adapter: InferenceAdapter;
  model: CanonicalModel;
  reason: "primary" | "same_model_alternate" | "auto_pool";
};

export function isAutoModel(model: string): boolean {
  return model === "auto" || model === "mabdaa/auto";
}

function backendPriority(): string[] {
  const configured = getEnv().GATEWAY_BACKEND_PRIORITY;
  const real = getRealAdapters().map((a) => a.type);
  const order = configured
    ? configured
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : real;
  // The simulated adapter is only usable in non-production and must rank last.
  return testAdapterAllowed() ? [...order, "test"] : order;
}

/**
 * The labeled Test adapter may serve explicit requests in development/CI.
 * It is never registered in production and never chosen silently.
 */
function testAdapterAllowed(): boolean {
  const env = getEnv();
  return (
    env.NODE_ENV !== "production" &&
    (env.GATEWAY_ENABLE_TEST_ADAPTER || env.NODE_ENV === "test")
  );
}

function backendRank(type: string, order: string[]): number {
  const index = order.indexOf(type);
  return index === -1 ? order.length + 1 : index;
}

function modelRank(model: CanonicalModel): number {
  const id = `${model.canonicalId} ${model.displayName} ${model.upstreamModelId}`.toLowerCase();
  if (id.includes("auto:fast") || id.includes("auto-fast")) return 0;
  if (id.includes("free-router")) return 1;
  if (/\bfast\b|lightning|flash|turbo|nano/.test(id)) return 2;
  if (id.endsWith("/auto") || /(^|\/)auto(\/|$)/.test(id)) return 5;
  if (/reason|thinking|r1|qwq/.test(id)) return 8;
  return 4;
}

function meetsRequirements(
  model: CanonicalModel,
  request: ChatCompletionRequest,
): boolean {
  if (!model.capabilities.text) return false;
  if (requestHasTools(request) && !model.capabilities.toolCalling) return false;
  if (
    request.stream &&
    requestHasTools(request) &&
    !model.capabilities.streamingToolCalls
  ) {
    return false;
  }
  if (requestHasImages(request) && !model.capabilities.vision) return false;
  return true;
}

function dedupe(candidates: RouteCandidate[]): RouteCandidate[] {
  const seen = new Set<string>();
  const out: RouteCandidate[] = [];
  for (const candidate of candidates) {
    const key = `${candidate.adapter.type}:${candidate.model.upstreamModelId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  return out;
}

/**
 * Build the ordered failover plan.
 *
 * - Explicit model: the model's own backend first, then the same portable
 *   upstream ID on another configured backend. Never substitutes a different
 *   model for an explicit request.
 * - Auto: every eligible model across configured real backends, ranked by
 *   fast-lane hints and configured backend priority. Tools/vision narrow the
 *   pool so Auto never selects an incapable model.
 *
 * Unhealthy backends are moved to the end of the plan; if every backend is in
 * cooldown, the least-recently-failed one is still attempted so a provider can
 * recover without operator intervention.
 */
export async function buildRouteCandidates(params: {
  model: CanonicalModel;
  request: ChatCompletionRequest;
  auto: boolean;
  maxAttempts?: number;
}): Promise<RouteCandidate[]> {
  const env = getEnv();
  const order = backendPriority();
  const candidates: RouteCandidate[] = [];

  if (params.auto) {
    let pool = (await listRoutableModels()).filter((m) =>
      meetsRequirements(m, params.request),
    );

    // Only when no real provider is configured may the labeled simulator keep
    // local development usable. It is never mixed into a real Auto pool.
    if (pool.length === 0 && testAdapterAllowed()) {
      pool = (await listEnabledModels({ includeSimulated: true })).filter(
        (m) =>
          m.routingBackend === "test" &&
          m.enabled &&
          m.available &&
          meetsRequirements(m, params.request),
      );
    }

    const ranked = [...pool].sort((a, b) => {
      // Recently failing model ids go last, but stay in the pool as a last
      // resort. Backend order alone cannot see that one provider's catalogue
      // mixes working and dead entries.
      const aCooling = isModelCooling(modelKey(a.routingBackend, a.upstreamModelId));
      const bCooling = isModelCooling(modelKey(b.routingBackend, b.upstreamModelId));
      if (aCooling !== bCooling) return aCooling ? 1 : -1;

      const rank = modelRank(a) - modelRank(b);
      if (rank !== 0) return rank;
      const backend =
        backendRank(a.routingBackend, order) -
        backendRank(b.routingBackend, order);
      if (backend !== 0) return backend;
      return a.canonicalId.localeCompare(b.canonicalId);
    });

    for (const model of ranked) {
      const adapter = getAdapter(model.routingBackend);
      if (!adapter) continue;
      if (adapter.type === "test" && !testAdapterAllowed()) continue;
      candidates.push({ adapter, model, reason: "auto_pool" });
    }
  } else {
    const primary = getAdapter(params.model.routingBackend);
    if (
      primary &&
      (primary.type !== "test" || testAdapterAllowed())
    ) {
      candidates.push({
        adapter: primary,
        model: params.model,
        reason: "primary",
      });
    }

    const alternates = await findAlternateBackendMappings(params.model);
    for (const alternate of alternates) {
      if (!meetsRequirements(alternate, params.request)) continue;
      const adapter = getAdapter(alternate.routingBackend);
      if (!adapter) continue;
      if (adapter.type === "test" && !testAdapterAllowed()) continue;
      candidates.push({
        adapter,
        model: alternate,
        reason: "same_model_alternate",
      });
    }
  }

  const unique = dedupe(candidates);
  const healthy = unique.filter((c) => !isCircuitOpen(c.adapter.type));
  const cooling = unique.filter((c) => isCircuitOpen(c.adapter.type));

  // Lazily recheck cooling providers without adding latency: the probe uses
  // /models (no inference credits), is deduped and rate-limited, and the next
  // request benefits from the recovered state.
  for (const candidate of cooling) {
    void maybeRecoverBackend(candidate.adapter);
  }

  // If every backend is cooling, try the primary/least-failed one so a
  // recovered provider can come back without a restart.
  const ordered =
    healthy.length > 0 ? [...healthy, ...cooling] : unique.slice(0, 1);

  const maxAttempts = Math.max(
    1,
    params.maxAttempts ?? env.GATEWAY_MAX_ATTEMPTS,
  );
  return ordered.slice(0, maxAttempts);
}

/**
 * Server-side diagnostics for the routing plan (no credentials).
 */
export function describeRouteCandidates(candidates: RouteCandidate[]) {
  return candidates.map((c, index) => ({
    attempt: index + 1,
    backend: c.adapter.type,
    model: c.model.canonicalId,
    upstream_model: c.model.upstreamModelId,
    reason: c.reason,
  }));
}
