# Deployment

## Frontend / app (Vercel-compatible)

1. Set environment variables from `.env.example`.
2. Provision Neon and run `drizzle/0000_init.sql` (or `npm run db:migrate`).
3. Configure Clerk production instance.
4. Deploy Next.js app (`npm run build && npm start` or Vercel).

## Inference services

Run OmniRoute and/or FreeLLMAPI as **separate** internal services. Do not expose their admin UIs publicly. Point `OMNIROUTE_BASE_URL` / `FREELLMAPI_BASE_URL` at private network URLs.

## Docker

A Dockerfile is provided for the Mabdaa Next.js app. Inference backends should use their own compose/stack.

```bash
docker build -t mabdaa .
docker run --env-file .env.local -p 3000:3000 mabdaa
```

Do not purchase paid infra or activate paid subscriptions without explicit authorization.
