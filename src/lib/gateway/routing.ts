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

/** Default backend preference when GATEWAY_BACKEND_PRIORITY is unset. */
const DEFAULT_BACKEND_ORDER = ["freellmapi", "groq", "omniroute"];

function backendPriority(): string[] {
  const configured = getEnv().GATEWAY_BACKEND_PRIORITY;
  const real = getRealAdapters().map((a) => a.type);
  const defaultOrder = [...real].sort((a, b) => {
    const ai = DEFAULT_BACKEND_ORDER.indexOf(a);
    const bi = DEFAULT_BACKEND_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
  const order = configured
    ? configured
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : defaultOrder;
  // The simulated adapter is only usable in non-production and must rank last.
  return testAdapterAllowed() ? [...order, "test"] : order;
}

/**
 * How many lanes the highest-priority backend contributes before the plan
 * moves to the next backend. Free-tier routers often have one flaky lane
 * (`free-router`) followed by a maintained lane (`auto`) on the SAME backend;
 * interleaving one-by-one sent the second attempt to a different backend that
 * was dead, burning the shared timeout budget. Two lanes keeps that backend's
 * best fallback adjacent while still reaching another provider within four
 * attempts.
 */
const AUTO_LEAD_LANES = 2;

/**
 * Interleave across backends while preserving each group's internal rank.
 * The best-ranked backend contributes up to AUTO_LEAD_LANES candidates first;
 * every backend then contributes one candidate per round. This keeps Auto
 * resilient when a whole backend is down or rejects its credentials and the
 * attempt budget is small.
 */
function interleaveByBackend(models: CanonicalModel[]): CanonicalModel[] {
  const groups = new Map<string, CanonicalModel[]>();
  const order: string[] = [];
  for (const model of models) {
    let group = groups.get(model.routingBackend);
    if (!group) {
      group = [];
      groups.set(model.routingBackend, group);
      order.push(model.routingBackend);
    }
    group.push(model);
  }
  const out: CanonicalModel[] = [];
  const cursor = new Map<string, number>();
  for (let round = 0; ; round += 1) {
    let added = false;
    for (const backend of order) {
      const group = groups.get(backend)!;
      const start = cursor.get(backend) ?? 0;
      const count = round === 0 ? AUTO_LEAD_LANES : 1;
      for (let i = 0; i < count && start + i < group.length; i++) {
        out.push(group[start + i]!);
        added = true;
      }
      cursor.set(backend, start + count);
    }
    if (!added) break;
  }
  return out;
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

function modelRank(model: CanonicalModel, stream = false): number {
  const upstream = model.upstreamModelId.toLowerCase();
  const id = `${model.canonicalId} ${model.displayName} ${model.upstreamModelId}`.toLowerCase();
  // FreeLLMAPI's `free-router` occasionally returns an empty SSE stream while
  // its maintained `auto` lane streams reliably; for streaming requests lead
  // with `auto` so a flaky empty stream does not consume the shared budget.
  if (stream && (upstream === "auto" || upstream === "kilo-auto")) return 0;
  if (id.includes("auto:fast") || id.includes("auto-fast")) return 0;
  if (id.includes("free-router")) return 1;
  // Generic router lanes (FreeLLMAPI `auto`/`kilo-auto`, OmniRoute `auto/*`)
  // are maintained by the upstream router and stay working as catalogue names
  // go stale. Rank them ahead of named "fast" models, which can 404 upstream.
  if (
    upstream === "auto" ||
    upstream === "kilo-auto" ||
    upstream.startsWith("auto:") ||
    upstream.startsWith("auto/")
  ) {
    return 2;
  }
  if (/\bfast\b|lightning|flash|turbo|nano/.test(id)) return 3;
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

      const rank =
        modelRank(a, Boolean(params.request.stream)) -
        modelRank(b, Boolean(params.request.stream));
      if (rank !== 0) return rank;
      const backend =
        backendRank(a.routingBackend, order) -
        backendRank(b.routingBackend, order);
      if (backend !== 0) return backend;
      return a.canonicalId.localeCompare(b.canonicalId);
    });

    const scheduled = interleaveByBackend(ranked);
    for (const model of scheduled) {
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

  // Cooldown only demotes a backend; it never truncates the plan. Even when
  // every backend is cooling, the complete failover order stays available so
  // one recovered provider — or another model on the same provider — can serve
  // the request without operator intervention.
  const ordered = [...healthy, ...cooling];

  const maxAttempts = Math.max(
    1,
    params.maxAttempts ?? env.GATEWAY_MAX_ATTEMPTS,
  );
  // Auto returns the full plan because the gateway enforces the attempt budget
  // itself: candidates skipped after a backend's credentials are rejected must
  // not eat into the GATEWAY_MAX_ATTEMPTS real upstream calls. Explicit plans
  // have at most one entry per backend, so slicing is safe.
  return params.auto ? ordered : ordered.slice(0, maxAttempts);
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
