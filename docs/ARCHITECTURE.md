# Mabdaa Architecture

```
┌─────────────┐     ┌──────────────┐     ┌────────────────────┐
│ Mabdaa Chat   │────▶│  Mabdaa API    │────▶│   Mabdaa Gateway     │
│ /app/chat   │     │  /v1/*       │     │ auth · route · failover│
└─────────────┘     └──────────────┘     └─────────┬──────────┘
                                                   │
                         ┌─────────────────────────┼─────────────────────────┐
                         ▼                         ▼                         ▼
                   OmniRoute                 FreeLLMAPI                 TestAdapter
                   (priority 1)              (priority 2)               (dev only)
                         │                         │
                         └──────────┬──────────────┘
                                    ▼
                         Free-tier upstream providers
                         (operator-configured keys)
```

## Principles

1. Customers authenticate to **Mabdaa** (Clerk session or `mabdaa_` API keys).
2. Upstream credentials never leave the server environment.
3. Models are discovered from backends and stored as **canonical Mabdaa IDs**.
4. Chat and API share the same gateway and routing system. Usage is recorded as
   statistics only: there are no customer credits, quotas, or rate limits.
5. Auto fails over across configured real backends; an explicit model only fails over to
   the same portable upstream ID on another backend.
6. Once streaming content is forwarded, backends are not switched.
7. All failures leave through one OpenAI-compatible error layer; upstream internals and
   stack traces never reach clients.
8. Backend and per-model health live in process memory, not the database. Each instance
   learns on its own; a cold start costs one re-probe, never a wrong answer (see
   `docs/ROUTING.md#scope-per-process-by-design`).

## Request lifecycle

```
auth -> Zod validation -> model resolve -> capability gate
     -> candidate plan (healthy first, max attempts) -> attempt
     -> success response | retryable failure -> next candidate
     -> normalized error (502/504/... , request_id)
```

Streaming inserts a pre-commit buffer: the generator yields only after a provider produced
content, so failures before that point still map to HTTP statuses.

## Key modules

| Path | Role |
| --- | --- |
| `src/lib/gateway` | Request lifecycle, routing, errors |
| `src/lib/gateway/routing.ts` | Candidate ordering / eligibility |
| `src/lib/gateway/circuit.ts` | Failure streaks, cooldown, lazy probes |
| `src/lib/gateway/model-health.ts` | Per-model failure memory (Auto pool ordering) |
| `src/lib/gateway/errors.ts` | Single public error schema |
| `src/lib/gateway/tools.ts` | Tool schemas, validation, normalization |
| `src/lib/gateway/capabilities.ts` | Conservative capability inference |
| `src/lib/gateway/adapters` | OmniRoute, FreeLLMAPI, Groq, Test |
| `src/lib/rate-limit` | Legacy opt-in limiter (API routes never call it) |
| `src/lib/auth` | Session, API key auth, RBAC |
| `src/lib/db` | Drizzle schema + client |
| `src/lib/api-keys` | Secure key generation / hashing |
| `src/app/api/v1` | Public OpenAI-compatible routes |
| `src/app/api/chat` | Workspace streaming chat |
