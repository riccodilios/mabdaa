# Mabdaa inference providers

Last verification date: **2026-11-29**.

Only providers in **category 1** (free API) or **explicitly authorized category 3** (free API permitted for production Customer Applications) may be enabled in public production.

## Production (Netlify)

### Groq Cloud (authorized)

| Field | Value |
| --- | --- |
| Provider | Groq |
| Category | **3** — Customer Application + End Users allowed; no account resale/lease |
| API docs | https://console.groq.com/docs |
| Endpoint | `https://api.groq.com/openai/v1` |
| Auth | `Authorization: Bearer {GROQ_API_KEY}` |
| Models | Discovered via `GET /models` at runtime; canonical IDs `mabdaa/groq/<upstream>` |
| Free-tier | Hard RPM / RPD / TPM per model on Free plan (see Groq console rate limits; re-check before launch) |
| Streaming | Yes (OpenAI-compatible SSE) |
| Usage restrictions | Services Agreement (last modified 2026-06-22): integrate into Customer Application; do not resell/lease access; Cloud Services framed for developers/businesses, not “consumer use” of Groq itself |
| Public redistribution | End Users through Mabdaa OK; **do not** expose raw Groq keys or sell Groq access as a standalone product |
| Env | `GROQ_API_KEY` (required in production). Optional `GROQ_BASE_URL` for tests only |
| Last verification | 2026-11-29 |

Models are **not invented**. Only IDs returned by Groq `GET /models` are registered. Chat `mabdaa/auto` prefers text chat models and skips whisper/guard/tts-like IDs by name heuristic.

## Explicitly excluded from production

| Provider | Category | Reason |
| --- | --- | --- |
| FreeLLMAPI | 2 — personal experimentation | Upstream README restricts intended use; not a public production dependency |
| OmniRoute (self-hosted) | 5 — local inference router | Requires always-on process; Netlify Functions cannot host it |
| Netlify AI Gateway | Paid-metered | Converts provider USD → Netlify credits; violates zero paid-inference policy |
| Gemini unpaid (AI Studio) | 2 / restricted | Paid required for API Clients in EEA/CH/UK; free positioned for getting started |
| GitHub Models | Retired / pre-release | Retired 2026-07-30; was not production-authorized |

## Local / development only

| Adapter | Env | Notes |
| --- | --- | --- |
| OmniRoute | `OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY` | Registered only when `NODE_ENV !== "production"` |
| FreeLLMAPI | `FREELLMAPI_BASE_URL`, `FREELLMAPI_API_KEY` | Same |
| Test | `GATEWAY_ENABLE_TEST_ADAPTER=true` | Simulated echo; never counts as real inference proof |

## Fail-closed behavior

- No Groq key in production → no real adapters → accurate error / health warning.
- Groq `429` / timeout / 5xx → retry only before first stream token; then surface error.
- User / global Mabdaa budgets exhausted → `429` quota errors.
- Netlify Free **300 credits/month** hard limit pauses the site when exhausted (platform); no auto-recharge on Free.
