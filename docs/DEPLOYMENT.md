# Deployment

## Netlify (production)

1. Connect repo `riccodilios/mabdaa` to Netlify site `mabdaa.netlify.app`.
2. Import env from `.env.production` (or set manually from `.env.example`).
3. **Required:** `GROQ_API_KEY` from https://console.groq.com (free tier).
4. **Remove** from Netlify if present: `OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY`, `FREELLMAPI_BASE_URL`, `FREELLMAPI_API_KEY`, `GATEWAY_ENABLE_TEST_ADAPTER`, `MABDAA_DEV_API_KEY`, `NODE_ENV`.
5. Provision Neon; ensure schema includes `backend_type` value `groq` and table `platform_usage` (`npm run db:push` or SQL in `scripts/migrate-groq-platform.sql`).
6. Configure Clerk for `https://mabdaa.netlify.app`.
7. Deploy. Verify `GET /api/health` shows Groq healthy.

Inference runs **inside** Next.js serverless routes (outbound HTTPS to Groq). No always-on VPS, Fly, Railway, or tunnel.

## Netlify Free limits

- **300 credits/month** hard limit (no auto-recharge on Free).
- Functions ~**60s** max; Mabdaa gateway timeout defaults to **55s**.
- Streaming supported; fail closed when Groq or Mabdaa budgets are exhausted.

## Local development

Optional OmniRoute / FreeLLMAPI on localhost for router experiments. Production ignores those adapters.

## Docker

Dockerfile builds the Mabdaa Next.js app only. Prefer Netlify for production hosting.

```bash
docker build -t mabdaa .
docker run --env-file .env.local -p 3000:3000 mabdaa
```

Do not purchase paid infra or activate paid subscriptions without explicit authorization.
