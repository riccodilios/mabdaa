import { getEnv } from "@/lib/env";
import { OpenAICompatibleAdapter } from "./openai-compatible";
import type { InferenceAdapter } from "../types";
import type { ModelCapabilities } from "@/lib/db/schema";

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
 * Groq's `/models` payload does not declare tool support, so only the model
 * families documented as tool-capable are advertised. Everything else is left
 * to explicit upstream metadata and defaults to false.
 *
 * ToS: Customer Application + End Users allowed; do not resell/lease the account.
 * Free-tier RPM/RPD/TPM are hard limits.
 */
function groqCapabilityHint(
  _raw: Record<string, unknown>,
  upstreamId: string,
): Partial<ModelCapabilities> | undefined {
  const id = upstreamId.toLowerCase();
  const toolCapable =
    /^(llama-3\.3-70b-versatile|llama-3\.1-8b-instant|llama-3\.1-70b-versatile)$/.test(
      id,
    ) ||
    /^(meta-llama\/llama-4-|openai\/gpt-oss-|moonshotai\/kimi-k2|qwen\/qwen3)/.test(
      id,
    ) ||
    /^groq\/compound/.test(id);

  const vision =
    /vision|llava|scout/.test(id) && /llama-4/.test(id)
      ? true
      : undefined;

  if (!toolCapable && vision === undefined) return undefined;
  return {
    ...(toolCapable
      ? { toolCalling: true, streamingToolCalls: true }
      : {}),
    ...(vision !== undefined ? { vision } : {}),
  };
}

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
    capabilitiesHint: groqCapabilityHint,
    familyToolInference: false,
  });
}
