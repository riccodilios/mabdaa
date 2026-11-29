import { getEnv } from "@/lib/env";
import type { InferenceAdapter, BackendType } from "../types";
import { createGroqAdapter } from "./groq";
import { createOmniRouteAdapter } from "./omniroute";
import { createFreeLLMAPIAdapter } from "./freellmapi";
import { createTestAdapter } from "./test";

/**
 * Production: Groq only (authorized free-tier Customer Application use).
 * Non-production: Groq (if keyed) → OmniRoute → FreeLLMAPI → optional Test.
 * Test never silently substitutes for a real backend in production.
 */
export function getAdapters(opts?: {
  includeTest?: boolean;
}): InferenceAdapter[] {
  const env = getEnv();
  const list: InferenceAdapter[] = [];
  const isProd = env.NODE_ENV === "production";

  const groq = createGroqAdapter();
  if (groq) list.push(groq);

  // Local / staging routers — never registered in production
  if (!isProd) {
    const omni = createOmniRouteAdapter();
    if (omni) list.push(omni);

    const free = createFreeLLMAPIAdapter();
    if (free) list.push(free);
  }

  const allowTest =
    !isProd &&
    (opts?.includeTest === true ||
      env.GATEWAY_ENABLE_TEST_ADAPTER ||
      env.NODE_ENV === "test");

  const hasReal = list.length > 0;
  if (allowTest && (!hasReal || opts?.includeTest === true || env.NODE_ENV === "test")) {
    list.push(createTestAdapter());
  } else if (allowTest && hasReal && env.GATEWAY_ENABLE_TEST_ADAPTER) {
    list.push(createTestAdapter());
  }

  return list;
}

/** Real backends only — never includes the simulated Test adapter. */
export function getRealAdapters(): InferenceAdapter[] {
  return getAdapters().filter((a) => a.type !== "test");
}

export function getAdapter(type: BackendType): InferenceAdapter | null {
  return (
    getAdapters({ includeTest: type === "test" }).find((a) => a.type === type) ??
    null
  );
}

export function hasRealInferenceConfigured(): boolean {
  return getRealAdapters().length > 0;
}
