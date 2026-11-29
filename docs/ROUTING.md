# Routing

## Backends inspected

### OmniRoute ([cheaper-inference/OmniRoute](https://github.com/cheaper-inference/OmniRoute))

- License: MIT
- Contract: OpenAI-compatible `/v1/chat/completions`, `/v1/models`
- Auth: Bearer API key from OmniRoute dashboard
- Typical local base: `http://localhost:20128/v1`
- Useful headers: `X-OmniRoute-Model`, `X-OmniRoute-Provider`, token headers

### FreeLLMAPI ([tashfeenahmed/freellmapi](https://github.com/tashfeenahmed/freellmapi))

- License: MIT (code)
- Contract: OpenAI-compatible `/v1` at typical `http://localhost:3001/v1`
- Auth: unified Bearer key from FreeLLMAPI Keys page
- Model listing supports `?available=true` / `execution_status`
- **Disclaimer (upstream README):** personal experimentation / learning — not a stable production redistribution substrate. Operators must respect each upstream free-tier provider’s terms.

## Mabdaa policy

1. Prefer OmniRoute when configured and healthy.
2. Fall back to FreeLLMAPI only for the **same** upstream model ID when both backends advertise it (visible in `mabdaa.fallback_backend`).
3. Never invent paid ChatGPT / OpenRouter / Claude commercial paths as defaults.
4. `GATEWAY_ENABLE_TEST_ADAPTER` provides a labeled `[SIMULATED]` echo adapter for CI/UI only — never a silent fallback when real backends exist, never in the production catalogue when real models are present.
5. FreeLLMAPI remains an **internal** local/dev routing backend. Do not expose it as a public multi-tenant redistribution of upstream free tiers.

## Local verification (real inference)

```bash
# Requires OmniRoute (:20128) + FreeLLMAPI (:3001) running with upstreams,
# and Mabdaa .env.local with OMNIROUTE_* / FREELLMAPI_* / MABDAA_DEV_API_KEY.
node scripts/verify-real-inference.mjs
```

Verified locally (see `docs/INFERENCE_VERIFICATION_REPORT.md`):

- OmniRoute upstream: Cloudflare AI Playground (no-auth, Playwright Chromium) + AI Horde connection
- OmniRoute sample model: `cfp/meta/llama-3.1-8b-instruct-fp8`
- FreeLLMAPI: unified key + keyless providers (e.g. OVH)

Circuit breakers open after repeated failures (cooldown ~30s).
