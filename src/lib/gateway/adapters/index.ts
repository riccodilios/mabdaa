import { getEnv } from "@/lib/env";
import type { InferenceAdapter, BackendType } from "../types";
import { createOmniRouteAdapter } from "./omniroute";
import { createFreeLLMAPIAdapter } from "./freellmapi";
import { createTestAdapter } from "./test";

/**
 * Default priority: OmniRoute (1) → FreeLLMAPI (2).
 * Test adapter is opt-in via GATEWAY_ENABLE_TEST_ADAPTER and never
 * silently substitutes for a real backend.
 */
export function getAdapters(opts?: {
  includeTest?: boolean;
}): InferenceAdapter[] {
  const env = getEnv();
  const list: InferenceAdapter[] = [];

  const omni = createOmniRouteAdapter();
  if (omni) list.push(omni);

  const free = createFreeLLMAPIAdapter();
  if (free) list.push(free);

  const allowTest =
    opts?.includeTest === true ||
    env.GATEWAY_ENABLE_TEST_ADAPTER ||
    env.NODE_ENV === "test";

  // Only attach the simulated adapter when explicitly allowed AND
  // no real backends are configured — or when includeTest is forced for diagnostics.
  const hasReal = list.length > 0;
  if (allowTest && (!hasReal || opts?.includeTest === true || env.NODE_ENV === "test")) {
    list.push(createTestAdapter());
  } else if (allowTest && hasReal && env.GATEWAY_ENABLE_TEST_ADAPTER) {
    // Dev with real backends: still register test, but after real adapters
    // and only for explicit mabdaa/test/* model selection (see models.ts).
    list.push(createTestAdapter());
  }

  return list;
}

/** Real backends only — never includes the simulated Test adapter. */
export function getRealAdapters(): InferenceAdapter[] {
  return getAdapters().filter((a) => a.type !== "test");
}

export function getAdapter(type: BackendType): InferenceAdapter | null {
  return getAdapters({ includeTest: type === "test" }).find(
    (a) => a.type === type,
  ) ?? null;
}

export function hasRealInferenceConfigured(): boolean {
  return getRealAdapters().length > 0;
}
