# Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Tests

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Project layout

- `src/app` — routes (marketing, app, admin, api)
- `src/components` — UI
- `src/lib` — brand, auth, db, gateway
- `drizzle` — SQL migrations
- `docs` — engineering docs

Track progress in `IMPLEMENTATION_CHECKLIST.md`.
