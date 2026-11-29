# Mabdaa (مبدأ)

**INTELLIGENCE, WITHOUT BOUNDARIES.**

Mabdaa is a multi-model AI platform: chat workspace, OpenAI-compatible developer API, and an inference gateway that routes to operator-configured free backends (OmniRoute, FreeLLMAPI) — not a thin wrapper around paid ChatGPT / OpenRouter / Claude commercial APIs.

## Product surfaces

| Surface | Purpose |
| --- | --- |
| **Mabdaa Chat** | Authenticated workspace with streaming conversations |
| **Mabdaa API** | Public ` /v1` OpenAI-compatible API + key management |
| **Mabdaa Engine** | Gateway: auth, quotas, routing, usage, adapters |

## Stack

- Next.js App Router · TypeScript · Tailwind · Clerk · Neon PostgreSQL · Drizzle ORM · Vitest

## Quick start

```bash
cp .env.example .env.local
# Set GATEWAY_ENABLE_TEST_ADAPTER=true for local chat without real backends
# Optionally set Clerk, DATABASE_URL, OMNIROUTE_*, FREELLMAPI_*

npm install
npm run db:migrate   # when DATABASE_URL is set
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Developer API (OpenAI SDK)

```typescript
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.MABDAA_API_KEY,
  baseURL: "http://localhost:3000/v1",
});

const response = await client.chat.completions.create({
  model: "mabdaa/auto",
  messages: [{ role: "user", content: "Hello from Mabdaa" }],
});

console.log(response.choices[0].message.content);
```

Create an API key in `/app/developers/keys` after signing in (requires database).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run db:generate` | Generate Drizzle migrations |
| `npm run db:migrate` | Apply migrations |
| `npm run db:studio` | Drizzle Studio |

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [API](docs/API.md)
- [Routing](docs/ROUTING.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Security](docs/SECURITY.md)
- [Environment](docs/ENVIRONMENT.md)
- [Development](docs/DEVELOPMENT.md)
- [Implementation checklist](IMPLEMENTATION_CHECKLIST.md)

## Licensing note on backends

- **OmniRoute** — MIT
- **FreeLLMAPI** — MIT code license; README disclaimer: personal experimentation / learning, not production redistribution. Operators must comply with each upstream free-tier provider’s terms before enabling shared customer inference.

## Brand

Central config: `src/lib/brand.ts` (name, Arabic مبدأ, colors, domain).
