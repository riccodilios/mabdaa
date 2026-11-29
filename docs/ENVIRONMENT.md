# Environment

See `.env.example` for the exhaustive list of variables used by the implementation.
See `docs/PROVIDERS.md` for authorized inference providers.

## Minimum local UI

```
GATEWAY_ENABLE_TEST_ADAPTER=true
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

## Production (Netlify)

| Variable | Required for |
| --- | --- |
| Clerk keys | Auth, protected routes |
| `DATABASE_URL` | Persistence, API keys, quotas |
| `GROQ_API_KEY` | **Sole** production inference provider |
| `MABDAA_SUPER_ADMIN_CLERK_IDS` | Bootstrap super admins |

Do **not** set `OMNIROUTE_*` / `FREELLMAPI_*` / `GATEWAY_ENABLE_TEST_ADAPTER` / `MABDAA_DEV_API_KEY` / `NODE_ENV` on Netlify.

## Local full stack (optional)

| Variable | Required for |
| --- | --- |
| `GROQ_API_KEY` | Same as production (recommended) |
| `OMNIROUTE_*` / `FREELLMAPI_*` | Dev-only routers (`NODE_ENV !== production`) |

Startup warnings are available via `GET /api/health`.
