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
| `DATABASE_URL` | Persistence, API keys, usage stats |
| `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY` | OmniRoute inference backend |
| `FREELLMAPI_BASE_URL` + `FREELLMAPI_API_KEY` | FreeLLMAPI inference backend |
| `GROQ_API_KEY` | Optional Groq inference backend |
| `MABDAA_SUPER_ADMIN_CLERK_IDS` | Bootstrap super admins |

Every configured real backend can serve `mabdaa/auto`, and upstream credential
rejections are treated as backend failures (see `docs/ROUTING.md`). Upstream keys must
be kept current in Netlify; stale keys make that backend fail over or return 502
`provider_unavailable`, never 401 `invalid_api_key`.

Do **not** set `GATEWAY_ENABLE_TEST_ADAPTER` / `MABDAA_DEV_API_KEY` / `NODE_ENV` on Netlify.

## Local full stack (optional)

| Variable | Required for |
| --- | --- |
| `GROQ_API_KEY` | Same as production (recommended) |
| `OMNIROUTE_*` / `FREELLMAPI_*` | Dev-only routers (`NODE_ENV !== production`) |

## Gateway tuning

| Variable | Default | Purpose |
| --- | --- | --- |
| `GATEWAY_CONNECT_TIMEOUT_MS` | 10000 | Connect budget for `/models` health probes (chat headers use TTFB) |
| `GATEWAY_TTFB_TIMEOUT_MS` | 25000 | Response headers and first upstream byte |
| `GATEWAY_TOTAL_TIMEOUT_MS` | 50000 | Whole request, shared by failover |
| `GATEWAY_STREAM_IDLE_TIMEOUT_MS` | 30000 | Max gap between stream chunks |
| `GATEWAY_MAX_ATTEMPTS` | 4 | Upstream attempts including the first |
| `GATEWAY_FAILURE_THRESHOLD` | 3 | Consecutive failures before cooldown |
| `GATEWAY_COOLDOWN_MS` / `GATEWAY_COOLDOWN_MAX_MS` | 30000 / 300000 | Exponential cooldown bounds |
| `GATEWAY_HEALTH_PROBE_MIN_INTERVAL_MS` | 60000 | Minimum gap between `/models` probes |
| `GATEWAY_BACKEND_PRIORITY` | `freellmapi,groq,omniroute` | Comma-separated backend preference |

## Rate limits and quotas — unlimited

Mabdaa does **not** cap requests, tokens, credits, or RPM for any user or API key. The
public API routes do not call the limiter, quota enforcement is disabled, and responses
never emit `X-RateLimit-*` headers. `/v1/account` always reports `quota.unlimited: true`.

The variables below are legacy/deprecated: they are still parsed so older deployments
start, but they do not limit API traffic.

| Variable | Default | Status |
| --- | --- | --- |
| `MABDAA_RATE_LIMIT_ENABLED` | false | Ignored by API routes |
| `MABDAA_RATE_LIMIT_WINDOW_MS` | 60000 | Legacy limiter only |
| `MABDAA_API_KEY_RATE_LIMIT_RPM` | 0 | Ignored |
| `MABDAA_ACCOUNT_RATE_LIMIT_RPM` | 0 | Ignored |
| `MABDAA_IP_RATE_LIMIT_RPM` | 0 | Ignored |
| `MABDAA_GLOBAL_RATE_LIMIT_RPM` | 0 | Ignored |
| `MABDAA_ENFORCE_USER_QUOTAS` | false | Ignored |
| `MABDAA_ENFORCE_GLOBAL_QUOTAS` | false | Ignored |
| `DEFAULT_RATE_LIMIT_RPM` | 0 | Legacy default |

The `rate_limits` table and legacy limiter module remain for their own tests and
backwards compatibility only.

Startup warnings are available via `GET /api/health`.
