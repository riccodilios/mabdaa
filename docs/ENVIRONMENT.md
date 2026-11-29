# Environment

See `.env.example` for the exhaustive list of variables used by the implementation.

## Minimum local UI

```
GATEWAY_ENABLE_TEST_ADAPTER=true
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

## Full stack

| Variable | Required for |
| --- | --- |
| Clerk keys | Auth, protected routes |
| `DATABASE_URL` | Persistence, API keys, quotas |
| `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY` | Primary inference |
| `FREELLMAPI_BASE_URL` + `FREELLMAPI_API_KEY` | Secondary inference |
| `MABDAA_SUPER_ADMIN_CLERK_IDS` | Bootstrap super admins |

Startup warnings are available via `GET /api/health`.
