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

## Fail-closed behavior

- No configured real backend → accurate error / health warning.
- Upstream `429` / timeout / 5xx → retry only before first stream token; then surface error.
- User / global Mabdaa budgets exhausted → `429` quota errors.
- Netlify Free **300 credits/month** hard limit pauses the site when exhausted (platform); no auto-recharge on Free.
