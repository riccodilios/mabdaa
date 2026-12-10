# Database

- **Engine:** Neon PostgreSQL (serverless HTTP driver)
- **ORM:** Drizzle
- **Migrations:** `drizzle/0000_init.sql`, `drizzle/0001_rate_limits.sql` + `drizzle-kit`

## Core tables

users, projects, conversations, messages, models, routing_backends, api_keys, quotas, usage_records, provider_events, admin_audit_logs, files, rate_limits

`models.capabilities` includes `streamingToolCalls` in addition to `toolCalling`; older rows
are normalized at read time.

`rate_limits` stores `(bucket, window_start, count, updated_at)` with a composite primary key.
The gateway increments it with one atomic `INSERT ... ON CONFLICT DO UPDATE`, which makes the
fixed-window limit correct across multiple serverless instances. Bucket names are
`key:<apiKeyId>`, `account:<userId>`, `ip:<sha256 prefix>` and `global`.

Old windows can be pruned periodically:

```sql
DELETE FROM rate_limits WHERE window_start < now() - interval '1 day';
```

See `src/lib/db/schema.ts` for the source of truth.

## Apply migrations

The repository ships plain SQL in `drizzle/` (no drizzle-kit journal), and every file is
written to be idempotent. Apply one explicitly:

```bash
# With DATABASE_URL / DATABASE_URL_UNPOOLED set (or .env.local present):
node scripts/apply-sql.mjs drizzle/0001_rate_limits.sql
```

`npx drizzle-kit push` still works for early development. On a fresh deployment,
`0001_rate_limits.sql` must be applied or the gateway logs one warning and falls back to
per-instance counters (rate limits then apply per serverless instance, not globally).

API key secrets are never stored — only `key_prefix` + SHA-256 `key_hash`.
