# Mabdaa Architecture

```
┌─────────────┐     ┌──────────────┐     ┌────────────────────┐
│ Mabdaa Chat   │────▶│  Mabdaa API    │────▶│   Mabdaa Gateway     │
│ /app/chat   │     │  /v1/*       │     │ auth · quota · route│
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
4. Chat and API share the same gateway and quota system.
5. No silent model substitution; fallback only when the same model can be served.
6. Once streaming content is forwarded, backends are not switched.

## Key modules

| Path | Role |
| --- | --- |
| `src/lib/gateway` | Request lifecycle, routing, errors |
| `src/lib/gateway/adapters` | OmniRoute, FreeLLMAPI, Test |
| `src/lib/auth` | Session, API key auth, RBAC |
| `src/lib/db` | Drizzle schema + client |
| `src/lib/api-keys` | Secure key generation / hashing |
| `src/app/api/v1` | Public OpenAI-compatible routes |
| `src/app/api/chat` | Workspace streaming chat |
