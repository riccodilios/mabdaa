# Mabdaa Real Inference Verification Report

- Run: 2026-12-10 (local end-to-end, real upstream inference — no mocks)
- Host: Windows laptop `DESKTOP-SOMUAAJ` (shell runs natively, not in a container)
- Services: OmniRoute `http://localhost:20128/v1`, FreeLLMAPI `http://localhost:3001/v1`,
  Mabdaa `http://localhost:3000`
- Registry after live sync: 461 real models — FreeLLMAPI 47 available / 6 tool-capable,
  OmniRoute 414 / 237 tool-capable. `mabdaa/auto` reports `toolCalling: true`.

## Verified live

| Check | Result | Evidence |
|---|---|---|
| FreeLLMAPI reachable + auth | PASS | `GET /v1/models` → 200 (329 entries) with key; 401 without |
| OmniRoute reachable + auth | PASS | `GET /v1/models` → 200 (414 entries) with key; 401 without |
| Mabdaa sees both backends | PASS | `/api/health` `backends.freellmapi=true`, `omniroute=true`; adapters healthy |
| Auto non-stream inference | PASS | 200, `backend=omniroute`, `actual_model=zai-org/glm-5.2`, content `"ALFA"` |
| Auto streaming inference | PASS | 200 `text/event-stream`, 29 events, `[DONE]`, content `"BRAVO"` |
| **Real failover** | PASS | Auto returned 200 with `attempts=2` after the first provider failed; success came from the next eligible provider |
| Explicit model routing | PASS | `mabdaa/freellmapi/nemotron-3.5-lightning` → 200, `backend=freellmapi`, upstream `nvidia/nemotron-3.5-lightning:free`, `response.model` echoes the requested id — no substitution |
| Tool call (non-stream) | PASS | `finish_reason=tool_calls`, `get_weather({"city":"Cairo"})`, stable `id` |
| Tool call (streaming) | PASS | `delta.tool_calls` fragments, `finish_reason=tool_calls` |
| Full agent cycle | PASS | tool call → `role:"tool"` result `{tempC:31,condition:"sunny"}` → grounded final `"… sunny … 31 °C"` |
| Tool gate | PASS | tool request on a non-capable model → 400 `unsupported_feature`, `param:"tools"` |
| Error envelope | PASS | unknown model → 404 `model_not_found` with `request_id` |
| Per-model health | PASS | `/api/health` `modelHealth` shows failing ids (`omniroute:aihorde/*`, `freellmapi:free-router`) cooling; Auto pool still serves |

Live matrix summary for this run: **8 / 8 PASS**.

### Failover detail

Auto is allowed to use any eligible configured backend, so a dead first candidate is not
fatal. Observed directly: one Auto request recorded `attempts=2` and returned 200 from the
second provider. Per-model memory then stopped re-picking the id that had just failed,
while keeping it as a last-resort candidate.

### Tool-capability provenance

Tool support is taken from real upstream metadata, not guessed. FreeLLMAPI advertises
`supported_parameters` containing `tools`, `tool_choice`, `parallel_tool_calls`; those
models are marked capable and were exercised end to end. A model without that metadata
stays `toolCalling: false` and is gated, never silently simulated.

## Blocked by external infrastructure (not Mabdaa code)

| Item | Cause |
|---|---|
| Sustained repeated FreeLLMAPI runs | OVH upstream key intermittently returns 429 `rate_limited` with ~24 h cooldown for some models; a direct upstream call and a direct Mabdaa call to the same model both return 200 moments later, so this is upstream throttling |
| OmniRoute Cloudflare `auto/*` lanes | HTTP 503 until OmniRoute is started with `CLOUDFLARE_PLAYGROUND_CHROME_PATH` pointing at a working Chrome binary; Playwright 1.62.1 expects `chromium-1234`, whose `chrome-win64` folder had no `chrome.exe` |
| OmniRoute `uncloseai` lane | Upstream 401 — public beta closed, key registration closed |
| OmniRoute provider coverage | Only AI Horde configured by default; most `auto/*` targets are browser- or auth-closed |

These failures surface as real statuses (`429`, `502`, `503`) and are never hidden behind a
simulated success. When a single live run is hit by upstream throttling, the affected
request reports `429 upstream_rate_limited` (or `502 provider_unavailable` for a vanished
Auto pool), while other checks continue to pass.

## Notes

- Secrets are never included in this report.
- FreeLLMAPI is restricted to personal experimentation per its upstream README.
- A stale earlier report (2026-11-29) against remote hosts is superseded by this run.
