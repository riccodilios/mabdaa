import { getEnv } from "@/lib/env";

/**
 * Per-model failure memory for the Auto pool.
 *
 * The backend circuit breaker (`circuit.ts`) benches an entire provider, which
 * is the right granularity for an outage. It is too coarse for a catalogue
 * where a single provider advertises hundreds of models but only some of them
 * actually serve chat — OmniRoute, for example, lists AI Horde image models and
 * browser-backed lanes next to real chat models. Those fail per model, not per
 * backend, so a backend-only breaker keeps re-picking the same dead ids on
 * every request.
 *
 * This tracker remembers which concrete model ids failed recently and lets
 * routing sort them last. It never removes a model: if the pool is otherwise
 * empty, a cooling model is still attempted, so a provider recovering on its
 * own needs no operator action.
 *
 * State is per instance and intentionally cheap (a Map, no I/O). Losing it on
 * restart only costs one re-probe of the affected ids.
 */

type ModelFailure = {
  failures: number;
  cooldownUntil: number;
};

const failures = new Map<string, ModelFailure>();

export function modelKey(backend: string, upstreamModelId: string): string {
  return `${backend}:${upstreamModelId}`;
}

function cooldownMs(failures: number): number {
  const env = getEnv();
  const base = Math.max(1_000, env.GATEWAY_COOLDOWN_MS);
  const cap = Math.max(base, env.GATEWAY_COOLDOWN_MAX_MS);
  // A model that fails once is often a transient upstream hiccup; a model that
  // fails repeatedly is genuinely broken. Start short and grow.
  return Math.min(cap, base * Math.pow(2, Math.max(0, failures - 1)));
}

export function recordModelSuccess(key: string): void {
  failures.delete(key);
}

export function recordModelFailure(key: string): void {
  const existing = failures.get(key);
  const count = (existing?.failures ?? 0) + 1;
  failures.set(key, {
    failures: count,
    cooldownUntil: Date.now() + cooldownMs(count),
  });
}

export function isModelCooling(key: string, now = Date.now()): boolean {
  const entry = failures.get(key);
  if (!entry) return false;
  if (now >= entry.cooldownUntil) {
    // Expired entries stay until the next failure or success, so the
    // consecutive-failure count survives a cooldown and escalation works.
    return false;
  }
  return true;
}

/** Diagnostics for /api/health; no credentials or prompts. */
export function getModelHealthSnapshot() {
  const now = Date.now();
  const out: Record<string, { failures: number; coolingMs: number }> = {};
  for (const [key, entry] of failures.entries()) {
    out[key] = {
      failures: entry.failures,
      coolingMs: entry.cooldownUntil > now ? entry.cooldownUntil - now : 0,
    };
  }
  return out;
}

/** Test helper */
export function resetModelHealth(): void {
  failures.clear();
}
