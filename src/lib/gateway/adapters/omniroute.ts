import { getEnv } from "@/lib/env";
import { OpenAICompatibleAdapter } from "./openai-compatible";
import type { InferenceAdapter } from "../types";

/**
 * OmniRoute adapter.
 *
 * Contract (from OmniRoute docs / OpenAPI):
 * - Base: `{OMNIROUTE_BASE_URL}` typically `http://localhost:20128/v1`
 * - Auth: `Authorization: Bearer {OMNIROUTE_API_KEY}`
 * - `POST /chat/completions`, `GET /models`
 * - Response headers include `X-OmniRoute-Model`, `X-OmniRoute-Provider`,
 *   `X-OmniRoute-Tokens-In`, `X-OmniRoute-Tokens-Out`, etc.
 *
 * OmniRoute is a local-first OpenAI-compatible proxy (MIT).
 * Mabdaa never exposes OmniRoute admin or credentials to end users.
 */
export function createOmniRouteAdapter(): InferenceAdapter | null {
  const env = getEnv();
  if (!env.OMNIROUTE_BASE_URL || !env.OMNIROUTE_API_KEY) return null;

  return new OpenAICompatibleAdapter({
    type: "omniroute",
    name: "OmniRoute",
    baseUrl: env.OMNIROUTE_BASE_URL,
    apiKey: env.OMNIROUTE_API_KEY,
    defaultTimeoutMs: env.GATEWAY_DEFAULT_TIMEOUT_MS,
    extractProvider: (headers) =>
      headers.get("x-omniroute-provider") ?? undefined,
    extractActualModel: (body, headers, requested) =>
      headers.get("x-omniroute-model") ??
      (typeof body.model === "string" ? body.model : requested),
  });
}
