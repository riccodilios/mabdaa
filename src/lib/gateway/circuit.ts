import { getEnv } from "@/lib/env";
import type { AdapterHealth, BackendType, InferenceAdapter } from "./types";

type CircuitState = {
  consecutiveFailures: number;
  totalFailures: number;
  totalSuccesses: number;
  openCount: number;
  cooldownUntil: number | null;
  lastFailureAt: number | null;
  lastSuccessAt: number | null;
  lastProbeAt: number | null;
  lastProbeLatencyMs: number | null;
  lastProbeMessage: string | null;
  lastErrorStatus: number | null;
};

const circuits = new Map<BackendType, CircuitState>();
const inFlightProbes = new Map<BackendType, Promise<AdapterHealth>>();

function healthConfig() {
  const env = getEnv();
  return {
    failureThreshold: Math.max(1, env.GATEWAY_FAILURE_THRESHOLD),
    cooldownMs: Math.max(1_000, env.GATEWAY_COOLDOWN_MS),
    cooldownMaxMs: Math.max(
      Math.max(1_000, env.GATEWAY_COOLDOWN_MS),
      env.GATEWAY_COOLDOWN_MAX_MS,
    ),
    probeMinIntervalMs: Math.max(1_000, env.GATEWAY_HEALTH_PROBE_MIN_INTERVAL_MS),
  };
}

function getState(type: BackendType): CircuitState {
  let state = circuits.get(type);
  if (!state) {
    state = {
      consecutiveFailures: 0,
      totalFailures: 0,
      totalSuccesses: 0,
      openCount: 0,
      cooldownUntil: null,
      lastFailureAt: null,
      lastSuccessAt: null,
      lastProbeAt: null,
      lastProbeLatencyMs: null,
      lastProbeMessage: null,
      lastErrorStatus: null,
    };
    circuits.set(type, state);
  }
  return state;
}

function clearExpiredCooldown(state: CircuitState, now = Date.now()) {
  if (state.cooldownUntil && now >= state.cooldownUntil) {
    // Cooldown expired: allow a half-open attempt. The next real request (or
    // health probe) decides whether the provider returns to full rotation.
    state.cooldownUntil = null;
  }
}

export function isCircuitOpen(type: BackendType): boolean {
  const state = getState(type);
  clearExpiredCooldown(state);
  return Boolean(state.cooldownUntil && Date.now() < state.cooldownUntil);
}

/** True while the backend is serving normally (cooldown not active). */
export function isBackendAttemptable(type: BackendType): boolean {
  return !isCircuitOpen(type);
}

export function isProbeDue(type: BackendType): boolean {
  const state = getState(type);
  const now = Date.now();
  if (state.cooldownUntil && now < state.cooldownUntil) return false;
  if (!state.lastFailureAt) return false;
  const { probeMinIntervalMs } = healthConfig();
  return !state.lastProbeAt || now - state.lastProbeAt >= probeMinIntervalMs;
}

export function recordSuccess(type: BackendType) {
  const state = getState(type);
  state.consecutiveFailures = 0;
  state.openCount = 0;
  state.cooldownUntil = null;
  state.lastSuccessAt = Date.now();
  state.totalSuccesses += 1;
  state.lastProbeMessage = null;
}

export type RecordFailureOptions = {
  status?: number;
  retryable?: boolean;
  reason?: string;
  /** Definitive backend-wide failure (e.g. rejected credentials) opens at once. */
  tripImmediately?: boolean;
};

export function recordFailure(
  type: BackendType,
  options: RecordFailureOptions = {},
) {
  const state = getState(type);
  const now = Date.now();
  const cfg = healthConfig();

  state.consecutiveFailures += 1;
  state.totalFailures += 1;
  state.lastFailureAt = now;
  state.lastErrorStatus = options.status ?? null;

  // A non-retryable failure (bad request / auth) must not take a provider out
  // of rotation. Only count infrastructure failures toward cooldown.
  if (options.retryable === false) return;

  if (
    options.tripImmediately ||
    state.consecutiveFailures >= cfg.failureThreshold
  ) {
    state.openCount += 1;
    const backoff = Math.min(
      cfg.cooldownMaxMs,
      cfg.cooldownMs * Math.pow(2, Math.max(0, state.openCount - 1)),
    );
    state.cooldownUntil = now + backoff;
  }
}

/**
 * A health probe is stronger evidence than a single failed request. Mark the
 * backend unhealthy for one cooldown window, capped so it is always retried.
 */
function recordProbeFailure(type: BackendType, health: AdapterHealth) {
  const state = getState(type);
  const cfg = healthConfig();
  const now = Date.now();
  state.consecutiveFailures += 1;
  state.totalFailures += 1;
  state.lastFailureAt = now;
  state.lastProbeAt = now;
  state.lastProbeLatencyMs = health.latencyMs ?? null;
  state.lastProbeMessage = health.message?.slice(0, 300) ?? null;
  state.openCount += 1;
  const backoff = Math.min(
    cfg.cooldownMaxMs,
    cfg.cooldownMs * Math.pow(2, Math.max(0, state.openCount - 1)),
  );
  state.cooldownUntil = now + backoff;
}

function recordProbeSuccess(type: BackendType, health: AdapterHealth) {
  const state = getState(type);
  state.lastProbeAt = Date.now();
  state.lastProbeLatencyMs = health.latencyMs ?? null;
  state.lastProbeMessage = null;
  recordSuccess(type);
}

/**
 * Lightweight liveness probe. Uses the adapter's `/models` check, which does
 * not consume inference credits. Concurrent callers share one in-flight probe
 * and repeated probes are rate-limited.
 */
export async function probeBackend(
  adapter: InferenceAdapter,
  opts: { force?: boolean } = {},
): Promise<AdapterHealth> {
  const state = getState(adapter.type);
  const cfg = healthConfig();
  const now = Date.now();

  if (
    !opts.force &&
    state.lastProbeAt &&
    now - state.lastProbeAt < cfg.probeMinIntervalMs &&
    !isCircuitOpen(adapter.type)
  ) {
    return {
      healthy: true,
      latencyMs: state.lastProbeLatencyMs ?? undefined,
      checkedAt: new Date(state.lastProbeAt),
    };
  }

  const existing = inFlightProbes.get(adapter.type);
  if (existing) return existing;

  const probe = (async () => {
    try {
      const result = await adapter.healthCheck();
      if (result.healthy) recordProbeSuccess(adapter.type, result);
      else recordProbeFailure(adapter.type, result);
      return result;
    } catch (err) {
      const result: AdapterHealth = {
        healthy: false,
        message: err instanceof Error ? err.message : String(err),
        checkedAt: new Date(),
      };
      recordProbeFailure(adapter.type, result);
      return result;
    } finally {
      inFlightProbes.delete(adapter.type);
    }
  })();

  inFlightProbes.set(adapter.type, probe);
  return probe;
}

/**
 * Recheck an unhealthy backend when its cooldown has elapsed. This is called
 * lazily by routing so serverless instances do not need background timers.
 */
export async function maybeRecoverBackend(
  adapter: InferenceAdapter,
): Promise<boolean> {
  const type = adapter.type;
  const state = getState(type);
  const now = Date.now();

  if (state.cooldownUntil && now < state.cooldownUntil) return false;
  if (!state.lastFailureAt && !isCircuitOpen(type)) return true;
  if (!isProbeDue(type)) return !isCircuitOpen(type);

  const result = await probeBackend(adapter, { force: true });
  return result.healthy;
}

export type CircuitSnapshotEntry = CircuitState & {
  open: boolean;
  available: boolean;
  cooldownRemainingMs: number;
  probeDue: boolean;
};

export function getCircuitSnapshot() {
  const out: Record<string, CircuitSnapshotEntry> = {};
  const now = Date.now();
  for (const [type, state] of circuits.entries()) {
    const open = isCircuitOpen(type);
    out[type] = {
      ...state,
      open,
      available: !open,
      cooldownRemainingMs:
        state.cooldownUntil && state.cooldownUntil > now
          ? state.cooldownUntil - now
          : 0,
      probeDue: isProbeDue(type),
    };
  }
  return out;
}

export function getBackendHealth(type: BackendType) {
  return getCircuitSnapshot()[type] ?? null;
}

/** Test helper */
export function resetCircuits() {
  circuits.clear();
  inFlightProbes.clear();
}

/** Test helper: force a cooldown timestamp for deterministic tests. */
export function setCooldownForTests(type: BackendType, untilMs: number) {
  const state = getState(type);
  state.cooldownUntil = untilMs;
  state.openCount = Math.max(1, state.openCount);
}
