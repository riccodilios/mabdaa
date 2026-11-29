# Database

- **Engine:** Neon PostgreSQL (serverless HTTP driver)
- **ORM:** Drizzle
- **Migrations:** `drizzle/0000_init.sql` + `drizzle-kit`

## Core tables

users, projects, conversations, messages, models, routing_backends, api_keys, quotas, usage_records, provider_events, admin_audit_logs, files

See `src/lib/db/schema.ts` for the source of truth.

## Apply migrations

```bash
# With DATABASE_URL set:
npm run db:migrate
# or push schema during early development:
npx drizzle-kit push
```

API key secrets are never stored — only `key_prefix` + SHA-256 `key_hash`.
