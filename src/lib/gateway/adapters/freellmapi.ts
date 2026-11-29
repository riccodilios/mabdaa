import { getEnv } from "@/lib/env";
import { OpenAICompatibleAdapter } from "./openai-compatible";
import type { InferenceAdapter } from "../types";

/**
 * FreeLLMAPI adapter.
 *
 * Contract (from FreeLLMAPI docs/en/api/01-rest-api.md):
 * - Base: `{FREELLMAPI_BASE_URL}` (local FreeLLMAPI `/v1` endpoint)
 * - Auth: `Authorization: Bearer {FREELLMAPI_API_KEY}` (unified key from dashboard)
 * - `POST /chat/completions`, `GET /models` (supports `?available=true`, `?execution_status=ready`)
 * - Routing strategies: `auto`, `auto:fast`, `auto:smart`, etc.
 * - Response header `X-Routed-Via` indicates upstream provider path
 *
 * IMPORTANT: FreeLLMAPI README disclaimer — personal experimentation / learning.
 * Operators must comply with each upstream free-tier provider's terms.
 * Mabdaa uses FreeLLMAPI as an *internal* routing backend only.
 */
export function createFreeLLMAPIAdapter(): InferenceAdapter | null {
  const env = getEnv();
  if (!env.FREELLMAPI_BASE_URL || !env.FREELLMAPI_API_KEY) return null;

  return new OpenAICompatibleAdapter({
    type: "freellmapi",
    name: "FreeLLMAPI",
    baseUrl: env.FREELLMAPI_BASE_URL,
    apiKey: env.FREELLMAPI_API_KEY,
    defaultTimeoutMs: env.GATEWAY_DEFAULT_TIMEOUT_MS,
    // Only advertise models FreeLLMAPI marks ready — excludes needsKey/exhausted.
    modelsQuery: "execution_status=ready",
    extractProvider: (headers) =>
      headers.get("x-routed-via") ?? headers.get("x-provider") ?? undefined,
    extractActualModel: (body, headers, requested) =>
      headers.get("x-model") ??
      (typeof body.model === "string" ? body.model : requested),
  });
}
