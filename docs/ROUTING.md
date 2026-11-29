# Routing

## Production (Netlify)

**Primary backends:** OmniRoute + FreeLLMAPI on Northflank.

- OmniRoute base: public Northflank `/v1`
- FreeLLMAPI base: public Northflank `/v1`
- Canonical models: `mabdaa/omniroute/<upstream>` and `mabdaa/freellmapi/<upstream>`
- `mabdaa/auto` prefers the first healthy real backend; Test is never selected in production
- Groq stays optional and should remain unset when the goal is avoiding paid-route selection
- See `docs/PROVIDERS.md` for backend notes and verification date.

## Local / development backends

### OmniRoute ([cheaper-inference/OmniRoute](https://github.com/cheaper-inference/OmniRoute))

- Registered whenever `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY` are set
- Typical local base: `http://localhost:20128/v1`

### FreeLLMAPI ([tashfeenahmed/freellmapi](https://github.com/tashfeenahmed/freellmapi))

- Registered whenever `FREELLMAPI_BASE_URL` + `FREELLMAPI_API_KEY` are set
- Typical local base: `http://localhost:3001/v1`
- Upstream README: personal experimentation — not a public production dependency

### Test adapter

- `GATEWAY_ENABLE_TEST_ADAPTER=true` — labeled `[SIMULATED]` echo only
- Never silent fallback when real backends exist; never registered in production

## Policy

1. Production: use only explicitly configured real backends.
2. No paid fallback: if Groq is not configured, no Groq route can be selected.
3. Eligible failover requires the same portable upstream ID on another real backend; never mid-stream switch; never Test as silent substitute.
4. Fail closed on quota / missing backend credentials / upstream unavailability.
