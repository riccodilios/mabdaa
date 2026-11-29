import { getEnv } from "@/lib/env";
import { OpenAICompatibleAdapter } from "./openai-compatible";
import type { InferenceAdapter } from "../types";

const DEFAULT_GROQ_BASE = "https://api.groq.com/openai/v1";

/**
 * Groq Cloud — sole authorized production inference provider (free tier).
 *
 * Contract (https://console.groq.com/docs):
 * - Base: `https://api.groq.com/openai/v1` (override via GROQ_BASE_URL for tests)
 * - Auth: `Authorization: Bearer {GROQ_API_KEY}`
 * - `POST /chat/completions`, `GET /models` (OpenAI-compatible)
 * - Streaming: SSE `data:` lines + `[DONE]`
 *
 * ToS: Customer Application + End Users allowed; do not resell/lease the account.
 * Free-tier RPM/RPD/TPM are hard limits — fail closed on 429.
 */
export function createGroqAdapter(): InferenceAdapter | null {
  const env = getEnv();
  if (!env.GROQ_API_KEY) return null;

  return new OpenAICompatibleAdapter({
    type: "groq",
    name: "Groq",
    baseUrl: env.GROQ_BASE_URL ?? DEFAULT_GROQ_BASE,
    apiKey: env.GROQ_API_KEY,
    defaultTimeoutMs: env.GATEWAY_DEFAULT_TIMEOUT_MS,
    extractProvider: () => "groq",
    extractActualModel: (body, _headers, requested) =>
      typeof body.model === "string" ? body.model : requested,
  });
}
