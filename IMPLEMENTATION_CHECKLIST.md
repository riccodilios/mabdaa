# Mabdaa Implementation Checklist

Last updated: 2026-11-29

## Findings

- Repository was empty (greenfield). Scaffolded Next.js 16 + TypeScript + Tailwind.
- OmniRoute: MIT, OpenAI-compatible `/v1` (typical `http://localhost:20128/v1`).
- FreeLLMAPI: MIT code; README disclaimer — personal experimentation / learning, not production redistribution. Documented in `docs/ROUTING.md`.
- Mabdaa sits in front of these routers; customers never see upstream credentials.
- Inference is free-provider oriented via OmniRoute / FreeLLMAPI — not paid ChatGPT/OpenRouter/Claude commercial APIs as primary paths.

## Phase 1 — Foundation

- [x] Next.js App Router project
- [x] Design system / brand tokens (`src/lib/brand.ts`, globals.css)
- [x] Clerk authentication (optional locally; guest session when unset)
- [x] Neon + Drizzle schema + SQL migration (`drizzle/0000_init.sql`)
- [x] User sync + RBAC (user / admin / super_admin)
- [x] `.env.example` + env validation

## Phase 2 — Mabdaa Chat

- [x] App shell + sidebar
- [x] Conversations CRUD + persistence (when DB configured)
- [x] Streaming chat UI
- [x] Model selector (registry-driven)
- [x] Usage accounting hooks (via gateway)

## Phase 3 — Inference Engine

- [x] Gateway request lifecycle
- [x] OmniRouteAdapter
- [x] FreeLLMAPIAdapter
- [x] Health checks, circuit breaker, retry
- [x] Canonical model registry + sync
- [x] Controlled test adapter (no fake production inference)

## Phase 4 — Mabdaa API

- [x] `POST /v1/chat/completions` (rewrite → `/api/v1/...`)
- [x] `GET /v1/models`
- [x] `GET /v1/usage`
- [x] `GET /v1/account`
- [x] API key create/list/revoke (hashed storage)

## Phase 5 — Quotas & Admin

- [x] Unified quota enforcement
- [x] User / developer dashboards
- [x] Admin: users, models, providers, routing, usage, system

## Phase 6 — Advanced

- [x] File storage module scaffolding (`src/lib/files/storage.ts`)
- [ ] Full upload API + UI (composer control present but disabled until storage wired)
- [ ] Document extraction for PDF/DOCX
- [ ] Vision / search / image gen activation when backends support them

## Phase 7 — Production readiness

- [x] Unit tests (crypto, rbac, circuit, test adapter) — 9 passing
- [x] Docs suite under `docs/`
- [x] Typecheck / lint / build passing
- [x] Docker / deployment notes
- [x] E2E verified locally with test adapter: health, models, `/api/chat`, `/v1/chat/completions`
- [ ] Playwright e2e suite (scaffold dependency installed; scenarios pending)
- [ ] Neon migration applied in a live database (requires `DATABASE_URL`)
- [x] Live OmniRoute / FreeLLMAPI credentials smoke test (`scripts/verify-real-inference.mjs`, report in `docs/INFERENCE_VERIFICATION_REPORT.md`)
- [x] Test adapter demoted — simulated label; not silent fallback; excluded from catalogue when real models exist
- [x] FreeLLMAPI personal-use restriction documented in `docs/ROUTING.md`

## Missing external dependencies (operator must supply)

1. Clerk keys — auth for production
2. `DATABASE_URL` (Neon) — persistence, API keys, quotas
3. `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY` — primary free routing backend
4. `FREELLMAPI_BASE_URL` + `FREELLMAPI_API_KEY` — secondary free routing backend

With only `GATEWAY_ENABLE_TEST_ADAPTER=true`, chat and `/v1` work against the labeled echo adapter for local development.
