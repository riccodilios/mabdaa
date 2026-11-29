# Netlify-native gateway — implementation report

Date: **2026-11-29**

## What already existed

- Next.js 16 App Router on Netlify OpenNext
- OpenAI-compatible gateway (`/api/chat`, `/v1/*`) with SSE streaming
- Clerk + hashed `mabdaa_` API keys, Neon quotas, model catalogue
- OmniRoute + FreeLLMAPI adapters (localhost-oriented)

## What changed

- **Groq** adapter (`src/lib/gateway/adapters/groq.ts`) — production inference via outbound HTTPS
- Production adapter allowlist: **Groq only**; OmniRoute/FreeLLMAPI/Test are non-production
- `mabdaa/auto` prefers Groq chat models
- Gateway timeout default **55s** (Netlify ~60s cap)
- Per-user **RPM** enforcement + **global daily** request/token budgets (`platform_usage`)
- Tighter default user quotas
- Neon: `backend_type` += `groq`, table `platform_usage`
- Docs: `PROVIDERS.md`, updated ENVIRONMENT / DEPLOYMENT / ROUTING
- Production env generator strips localhost OmniRoute/FreeLLMAPI; expects `GROQ_API_KEY`

## Authorized production provider

| Provider | Category | Models | Free quotas |
| --- | --- | --- | --- |
| Groq | 3 (Customer Application + End Users; no account resale) | From live `GET /models` → `mabdaa/groq/<id>` | Hard Free-plan RPM/RPD/TPM (console; re-check before launch) |

Excluded: FreeLLMAPI, OmniRoute hosting, Netlify AI Gateway (paid-metered), Gemini unpaid for this public path.

## Streaming on Netlify

- Implementation preserved (Chat named SSE; `/v1` OpenAI SSE)
- Platform max **60s** / 20 MB streamed body — Mabdaa aborts at **55s**
- **Production E2E with real Groq tokens:** blocked until `GROQ_API_KEY` is set on Netlify

## Netlify credit implications (Free, 300 credits hard limit)

- No AI Gateway usage (avoids 180 credits / $1 model USD)
- Cost is Functions compute (10 credits/GB-hour) + web requests (2 credits / 10k)
- Rough: sparse chat traffic should stay within 300 credits; heavy concurrent streams can exhaust the allotment and **pause the site** (fail closed at platform)

## Remaining blockers

1. **`GROQ_API_KEY` not yet in Netlify / local env** — create free key at https://console.groq.com, set on Netlify, clear `OMNIROUTE_*` / `FREELLMAPI_*`
2. Groq free RPD/RPM will cap public usage — fail closed on 429
3. Operate Mabdaa as a Customer Application; do not resell raw Groq access
4. Redeploy after this commit + env update, then re-run Phase 9 checklist

## External inference server required?

**No**, when `GROQ_API_KEY` is configured. Netlify Functions call Groq directly.
