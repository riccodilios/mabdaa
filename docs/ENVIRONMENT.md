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

## Gateway tuning

| Variable | Default | Purpose |
| --- | --- | --- |
| `GATEWAY_CONNECT_TIMEOUT_MS` | 10000 | Connect / headers budget |
| `GATEWAY_TTFB_TIMEOUT_MS` | 25000 | First upstream byte |
| `GATEWAY_TOTAL_TIMEOUT_MS` | 50000 | Whole request, shared by failover |
| `GATEWAY_STREAM_IDLE_TIMEOUT_MS` | 30000 | Max gap between stream chunks |
| `GATEWAY_MAX_ATTEMPTS` | 3 | Upstream attempts including the first |
| `GATEWAY_FAILURE_THRESHOLD` | 3 | Consecutive failures before cooldown |
| `GATEWAY_COOLDOWN_MS` / `GATEWAY_COOLDOWN_MAX_MS` | 30000 / 300000 | Exponential cooldown bounds |
| `GATEWAY_HEALTH_PROBE_MIN_INTERVAL_MS` | 60000 | Minimum gap between `/models` probes |
| `GATEWAY_BACKEND_PRIORITY` | adapter order | Comma-separated backend preference |

## API rate limits

| Variable | Default | Scope |
| --- | --- | --- |
| `MABDAA_RATE_LIMIT_ENABLED` | true | Master switch |
| `MABDAA_RATE_LIMIT_WINDOW_MS` | 60000 | Fixed window size |
| `MABDAA_API_KEY_RATE_LIMIT_RPM` | `DEFAULT_RATE_LIMIT_RPM` | Per key |
| `MABDAA_ACCOUNT_RATE_LIMIT_RPM` | unset | Per account (keys + sessions) |
| `MABDAA_IP_RATE_LIMIT_RPM` | 0 (off) | Per client IP, hashed |
| `MABDAA_GLOBAL_RATE_LIMIT_RPM` | 0 (off) | Process/deployment-wide |

Counters are shared through the `rate_limits` table. If it is missing the gateway warns
once and falls back to per-instance counters; apply `drizzle/0001_rate_limits.sql`.

Startup warnings are available via `GET /api/health`.
