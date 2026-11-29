# Routing

## Production (Netlify)

**Sole provider:** Groq Cloud free tier (`GROQ_API_KEY`).

- Base: `https://api.groq.com/openai/v1`
- Canonical models: `mabdaa/groq/<upstream>`
- `mabdaa/auto` → first healthy Groq text chat model (skips whisper/guard/tts-like IDs)
- No paid fallback. No OmniRoute/FreeLLMAPI/Test in production.
- See `docs/PROVIDERS.md` for ToS category and verification date.

## Local / development backends

### OmniRoute ([cheaper-inference/OmniRoute](https://github.com/cheaper-inference/OmniRoute))

- Registered only when `NODE_ENV !== "production"`
- Typical local base: `http://localhost:20128/v1`

### FreeLLMAPI ([tashfeenahmed/freellmapi](https://github.com/tashfeenahmed/freellmapi))

- Registered only when `NODE_ENV !== "production"`
- Typical local base: `http://localhost:3001/v1`
- Upstream README: personal experimentation — not a public production dependency

### Test adapter

- `GATEWAY_ENABLE_TEST_ADAPTER=true` — labeled `[SIMULATED]` echo only
- Never silent fallback when real backends exist; never registered in production

## Policy

1. Production: Groq only.
2. Dev failover: same portable upstream ID across local backends only; never mid-stream switch; never Test as silent substitute.
3. Fail closed on quota / Groq 429 / missing `GROQ_API_KEY` in production.
