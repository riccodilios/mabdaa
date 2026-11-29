# Mabdaa Real Inference Verification Report

- Generated: 2026-11-29T09:50:46.427Z
- Updated: 2026-11-29T10:05:00.000Z
- Hosts: OmniRoute `http://localhost:20128/v1`, FreeLLMAPI `http://localhost:3001/v1`, Mabdaa `http://localhost:3000`
- Script: `node scripts/verify-real-inference.mjs`

| Component | Status | Evidence |
|---|---|---|
| OmniRoute service | tested | HTTP 200 at `:20128` (v3.8.54) |
| OmniRoute authentication | tested | Dashboard key `mabdaa-gateway` via `OMNIROUTE_API_KEY` |
| OmniRoute upstream providers | tested | Cloudflare AI Playground (no-auth + Playwright Chromium); AI Horde anonymous connection |
| OmniRoute model discovery | tested | 413 models from `GET /v1/models` |
| OmniRoute real inference | tested | `cfp/meta/llama-3.1-8b-instruct-fp8` → content `Principle`, ~5–40s, tokens returned |
| OmniRoute streaming | tested (intermittent) | Direct stream succeeded earlier; CFP can stall under load (`stream content stall` after keepalives). Non-stream remains reliable. |
| FreeLLMAPI service | tested | HTTP 200 at `:3001` |
| FreeLLMAPI authentication | tested | Unified key via `FREELLMAPI_API_KEY` |
| FreeLLMAPI upstream providers | tested | Keyless providers through FreeLLMAPI (e.g. OVH / kilo / auto routing) |
| FreeLLMAPI model discovery | tested | 337 catalogue models; 52 ready advertised in Mabdaa registry |
| FreeLLMAPI real inference | tested | `auto` → real model content (not simulated) |
| FreeLLMAPI streaming | tested | SSE with content deltas |
| Mabdaa model registry | tested | 465 real models (`mabdaa/omniroute/…`, `mabdaa/freellmapi/…`); no simulated rows in public catalogue |
| Mabdaa Chat real inference | tested | `/api/chat` stream via OmniRoute + FreeLLMAPI with real content |
| Mabdaa API real inference | tested | `POST /api/v1/chat/completions` OmniRoute non-stream + FreeLLMAPI stream/non-stream |
| Streaming (Mabdaa pipeline) | tested | Verified end-to-end via FreeLLMAPI; OmniRoute CFP stream flaky upstream |
| Unified usage accounting | implemented | Gateway records backend/provider/tokens; DB persistence requires `DATABASE_URL` |
| Test adapter demotion | tested | Never silent fallback; excluded from catalogue when real models exist; `[SIMULATED]` label |
| FreeLLMAPI redistribution | documented | Personal experimentation/learning only — keep local/dev; not public multi-tenant redistribution |

## Root cause (before this work)

Mabdaa only had the Test adapter active because:

1. `OMNIROUTE_*` / `FREELLMAPI_*` were unset in `.env.local`
2. OmniRoute and FreeLLMAPI were not running / not reachable
3. OmniRoute had no working upstream until Cloudflare Playground Playwright + AI Horde were connected
4. Clerk middleware blocked `/api/models` and `/api/chat` (fixed)

## How to re-verify

```bash
# Terminals: OmniRoute (omniroute), FreeLLMAPI (services/freellmapi), Mabdaa (npm run dev)
node scripts/verify-real-inference.mjs
```

Required env (server-side only): `OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY`, `FREELLMAPI_BASE_URL`, `FREELLMAPI_API_KEY`, optional `MABDAA_DEV_API_KEY` for local API tests without Clerk/DB keys.

## Credentials still optional / operator actions

| Need | Where | Notes |
|---|---|---|
| Paid OmniRoute providers | OmniRoute dashboard → Providers | Not required; free CFP + Horde work |
| FreeLLMAPI provider keys | FreeLLMAPI Keys UI | Optional — keyless providers already work |
| Neon `DATABASE_URL` | `.env.local` | Needed for durable usage/quota/API keys |
| Production Mabdaa API keys | `/app` keys UI after DB + Clerk | `MABDAA_DEV_API_KEY` is development-only |

Secrets are never included in this report.
