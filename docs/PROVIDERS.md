# Mabdaa inference providers

Last verification date: **2026-11-29**.

Only providers in **category 1** (free API) or **explicitly authorized category 3** (free API permitted for production Customer Applications) may be enabled in public production.

## Production (Netlify)

### OmniRoute

| Field | Value |
| --- | --- |
| Provider | OmniRoute |
| Endpoint | Netlify env `OMNIROUTE_BASE_URL` |
| Auth | `Authorization: Bearer {OMNIROUTE_API_KEY}` |
| Models | Discovered via `GET /models`; canonical IDs `mabdaa/omniroute/<upstream>` |
| Streaming | Yes (OpenAI-compatible SSE) |
| Last verification | 2026-11-29 |

### FreeLLMAPI

| Field | Value |
| --- | --- |
| Provider | FreeLLMAPI |
| Endpoint | Netlify env `FREELLMAPI_BASE_URL` |
| Auth | `Authorization: Bearer {FREELLMAPI_API_KEY}` |
| Models | Discovered via `GET /models`; canonical IDs `mabdaa/freellmapi/<upstream>` |
| Streaming | Yes (OpenAI-compatible SSE) |
| Last verification | 2026-11-29 |

Models are **not invented**. Only IDs returned by the configured backends are registered.

## Optional / excluded for zero-paid routing

| Provider | Category | Reason |
| --- | --- | --- |
| Groq Cloud | 3 / paid-capable | Leave `GROQ_API_KEY` unset when you want to guarantee no Groq route is selectable |
| Netlify AI Gateway | Paid-metered | Converts provider USD → Netlify credits; violates zero paid-inference policy |
| Gemini unpaid (AI Studio) | 2 / restricted | Paid required for API Clients in EEA/CH/UK; free positioned for getting started |
| GitHub Models | Retired / pre-release | Retired 2026-07-30; was not production-authorized |

## Local / development only

| Adapter | Env | Notes |
| --- | --- | --- |
| OmniRoute | `OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY` | Works in local or production |
| FreeLLMAPI | `FREELLMAPI_BASE_URL`, `FREELLMAPI_API_KEY` | Works in local or production |
| Test | `GATEWAY_ENABLE_TEST_ADAPTER=true` | Simulated echo; never counts as real inference proof |

## Capability metadata

`GET /models` is the source of truth for what each model may be asked to do.

| Field | Meaning |
| --- | --- |
| `capabilities.toolCalling` | OpenAI-style `tools` / `tool_choice` supported |
| `capabilities.streamingToolCalls` | tool-call deltas supported while streaming |
| `capabilities.vision` | image parts accepted |
| `supported_parameters` | OpenRouter-style list (`tools`, `tool_choice`, …) |

Inference order: explicit adapter hints → upstream metadata (`supports_tools`,
`supported_parameters`, `features`, `modalities`) → conservative family inference (only for
adapters that opt in) → `false`.

- Groq: only documented tool families are marked capable (`llama-3.x`, `llama-4`,
  `openai/gpt-oss-*`, `kimi-k2`, `qwen3`, `groq/compound`).
- FreeLLMAPI / OmniRoute: depend on the upstream catalogue metadata. Family names alone do
  not set `toolCalling`.
- Non-chat IDs (embeddings, rerank, whisper, TTS, moderation, image) are never advertised as
  text/tool models.

A request for tools on a model without `toolCalling` returns HTTP 400 (`unsupported_feature`)
instead of sending unsupported fields upstream. This metadata must be verified against a
live upstream before being relied on — see the verification note below.

## Verification status

The adapter contract is covered by automated tests against a fake OpenAI-compatible
upstream (`src/lib/gateway/tools.test.ts`, `sdk-compat.test.ts`). A live tool-calling check
requires a reachable FreeLLMAPI/OmniRoute instance and valid credentials; when those are not
reachable from the build host, live verification must be repeated before claiming a specific
real model supports tools.

## Fail-closed behavior

- No configured real backend → accurate error / health warning.
- Upstream `429` / timeout / 5xx → retry only before first stream token; then surface error.
- Upstream `401` / `403` (provider rejecting Mabdaa's configured credentials) → backend
  availability failure: fail over to another configured backend, or return
  `502 provider_unavailable`; never `401 invalid_api_key` for the customer.
- No customer credits, quotas, or rate limits exist; only upstream throttling across every
  candidate yields `429 upstream_rate_limited` with `Retry-After`.
- Netlify Free **300 credits/month** hard limit pauses the site when exhausted (platform); no auto-recharge on Free.
