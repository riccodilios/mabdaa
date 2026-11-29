import type { BackendType } from "./types";

type CircuitState = {
  failures: number;
  cooldownUntil: number | null;
  lastFailureAt: number | null;
  lastSuccessAt: number | null;
};

const FAILURE_THRESHOLD = 3;
const COOLDOWN_MS = 30_000;

const circuits = new Map<BackendType, CircuitState>();

function getState(type: BackendType): CircuitState {
  let state = circuits.get(type);
  if (!state) {
    state = {
      failures: 0,
      cooldownUntil: null,
      lastFailureAt: null,
      lastSuccessAt: null,
    };
    circuits.set(type, state);
  }
  return state;
}

export function isCircuitOpen(type: BackendType): boolean {
  const state = getState(type);
  if (state.cooldownUntil && Date.now() < state.cooldownUntil) return true;
  if (state.cooldownUntil && Date.now() >= state.cooldownUntil) {
    state.cooldownUntil = null;
    state.failures = 0;
  }
  return false;
}

export function recordSuccess(type: BackendType) {
  const state = getState(type);
  state.failures = 0;
  state.cooldownUntil = null;
  state.lastSuccessAt = Date.now();
}

export function recordFailure(type: BackendType) {
  const state = getState(type);
  state.failures += 1;
  state.lastFailureAt = Date.now();
  if (state.failures >= FAILURE_THRESHOLD) {
    state.cooldownUntil = Date.now() + COOLDOWN_MS;
  }
}

export function getCircuitSnapshot() {
  const out: Record<string, CircuitState & { open: boolean }> = {};
  for (const [type, state] of circuits.entries()) {
    out[type] = {
      ...state,
      open: isCircuitOpen(type),
    };
  }
  return out;
}

/** Test helper */
export function resetCircuits() {
  circuits.clear();
}
