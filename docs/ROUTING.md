# Routing

## Production (Netlify)

Configured real backends are the only inference sources:

- OmniRoute base: public `/v1` via `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY`
- FreeLLMAPI base: public `/v1` via `FREELLMAPI_BASE_URL` + `FREELLMAPI_API_KEY`
- Groq is optional (`GROQ_API_KEY`, `GROQ_BASE_URL` override for tests)
- Canonical models: `mabdaa/<backend>/<upstream-id>`
- `mabdaa/auto` may use any eligible model from any configured real backend
- The Test adapter is never registered in production and never a silent substitute

## How a request is routed

1. **Validate** body (Zod) and tool shape.
2. **Resolve model**: explicit canonical/upstream ID, or the Auto entry.
3. **Capability gate**: explicit tool/vision requests on an incapable model fail with 400.
   Auto instead narrows its candidate pool to capable models.
4. **Build the plan** (`src/lib/gateway/routing.ts`):
   - Explicit model: its own backend first, then the *same portable upstream ID* on
     another configured backend. No different-model substitution, ever.
   - Auto: every routable model that meets the request's requirements. Maintained router
     lanes (`free-router`, `auto`, `kilo-auto`, `auto:fast`, `auto/*`) rank ahead of named
     "fast" catalogue entries, then `GATEWAY_BACKEND_PRIORITY`, then canonical ID. Named
     models can go stale upstream even while still listed by `/models`; router lanes are
     maintained by the backend router and are the most reliable Auto picks.
   - The Auto plan is **interleaved across backends** (preserving each backend's
     internal rank): the highest-priority backend contributes its top two lanes first
     (e.g. FreeLLMAPI `free-router` then `auto`), then backends take turns one lane at
     a time. This keeps a backend's maintained fallback adjacent to its flaky lane
     while one failing backend cannot consume the whole attempt budget.
   - Recently failing **model IDs** move to the end of the Auto pool (see below). They are
     still tried when nothing else is left, so a recovered model needs no restart.
   - Backends in cooldown move to the end. Cooldown only demotes: even if everything is
     cooling, the full failover order stays available so a recovered provider can come
     back without a restart.
5. **Attempt up to `GATEWAY_MAX_ATTEMPTS`** (default 4) real upstream calls within one
   shared `GATEWAY_TOTAL_TIMEOUT_MS` budget. The Auto plan keeps additional candidates so
   that models skipped after a backend's credentials are rejected do not consume the
   budget. The route responds with the request ID used in logs.

### What is retried

| Failure | Retried? |
| --- | --- |
| 500 / 502 / 503 / 504 | Yes, next candidate |
| Connection reset / DNS / refused / socket hang up | Yes |
| Response-header / TTFB, overall, or stream-idle timeout | Yes |
| Upstream 408 / 429 | Yes (classified timeout / rate limit) |
| Upstream credential rejection (provider returns 401/403) | Yes — classified as backend availability failure; remaining candidates on that backend are skipped for the request and its circuit opens immediately |
| Invalid request (400), explicit model not found (404), legacy customer quota | No |
| Explicit model request where no alternate backend has the same upstream ID | No failover |

Customer authentication happens before the gateway runs, so an `auth` failure inside the
inference loop is always the upstream rejecting Mabdaa's server-side credentials. It opens
the backend circuit immediately (without waiting for `GATEWAY_FAILURE_THRESHOLD`), records
a model failure, and fails over. It is never forwarded to the client as
`401 invalid_api_key`.

An Auto-selected upstream that disappears (`not_found`) may be replaced by another
provider. An explicit model request never is.

### Auto vs explicit failure codes

When the whole candidate pool fails, the status the client sees depends on what was asked:

| Request | Last upstream failure | Client response |
| --- | --- | --- |
| `mabdaa/auto` | every candidate 404 / `not_found` | **502** `provider_unavailable` — the caller asked for "any working model", not a specific id, so a vanished pool is an availability problem |
| Explicit `mabdaa/<backend>/<id>` | 404 / `not_found` | **404** `model_not_found` — the caller named the model, so the truth is kept |
| Any model | upstream credential rejection (provider 401/403) on every candidate | **502** `provider_unavailable` — never `401 invalid_api_key`; the customer's key was valid |
| Any model | every candidate throttled (429) | **429** `upstream_rate_limited` with `Retry-After` — never presented as the customer's own quota |

### Per-model failure memory

`src/lib/gateway/model-health.ts` remembers which concrete **model IDs** failed recently.
This is deliberately narrower than the backend circuit breaker:

- One provider can advertise hundreds of models while only some serve chat. OmniRoute, for
  example, lists AI Horde image models and browser-backed lanes next to real chat models.
  Those fail per model, not per backend.
- A model that 404s, throttles, or throws an infrastructure error is recorded and sorted to
  the end of the next Auto plan for an exponential cooldown
  (`GATEWAY_COOLDOWN_MS` → `GATEWAY_COOLDOWN_MAX_MS`). A success clears the entry.
- Cooling models are **never removed**. If the pool is otherwise empty they are still tried,
  so a provider recovering on its own needs no operator action.
- `getModelHealthSnapshot()` exposes `{ failures, coolingMs }` per `backend:model` under
  `modelHealth` in `GET /api/health` (no credentials or prompts).

### Streaming

The stream generator buffers until the first content-bearing chunk (text, tool-call delta,
refusal, or finish reason). Before that point nothing has been sent, so the HTTP route can
return a real 4xx/5xx. After content is delivered:

- the request is not restarted on another provider (no duplicate output/billing),
- the provider is still recorded as failed for future routing,
- the client receives a final SSE error frame with `code: "stream_interrupted"`.

## Health, cooldown and recovery

`src/lib/gateway/circuit.ts`:

- Counts **consecutive** infrastructure failures per backend.
- At `GATEWAY_FAILURE_THRESHOLD` (default 3) the backend enters cooldown. Upstream
  credential rejections (401/403 from a provider) are definitive backend-wide failures and
  open the circuit immediately; they are never treated as non-retryable customer errors.
- Cooldown doubles per repeated outage: `GATEWAY_COOLDOWN_MS` → `GATEWAY_COOLDOWN_MAX_MS`
  (default 30 s → 5 min).
- Non-retryable failures (bad request, explicit 404, legacy quota) never open the circuit.
- Probing is lazy, not scheduled: when routing sees a cooling backend it triggers at most a
  deduped, rate-limited `GET /models` recheck — no inference credits are spent. Probes are
  separated by `GATEWAY_HEALTH_PROBE_MIN_INTERVAL_MS` (default 60 s).
- Any successful completion or probe resets the failure streak immediately.
- `getCircuitSnapshot()` exposes counts, last status, cooldown remaining and probe timing
  for diagnostics (no credentials).

### Scope: per-process by design

Circuit-breaker state (`circuit.ts`) and per-model memory (`model-health.ts`) live in a
process-local `Map`. They are **not** shared through Postgres or any other store. The
trade-off:

- **Why local.** Zero I/O on the hot path, no schema or migration, and no risk of one
  instance's transient network blip benching a healthy backend for everyone. With
  serverless or multi-instance deployments each instance learns independently and a cold
  start simply re-probes once.
- **What it costs.** A failure seen by instance A is invisible to instance B until B tries
  the same model itself; a warm instance may avoid a bad model that a fresh one still
  picks once. Worst case is one extra failed attempt per model per process, bounded by the
  cooldown window, not a correctness issue.
- **Decision.** Not shared today. The extra failed attempt is cheap and self-healing, and
  the alternative (a shared table with TTL eviction and concurrent writers) adds moving
  parts for no measurable reliability gain at the current scale. Sharing would only be
  warranted if the fleet grew enough that repeated cross-instance re-probing became a
  meaningful share of upstream failures; at that point the same `backend:model` keys in
  `model-health.ts` map cleanly onto a table.

## Timeouts

Independent, configurable stages (`src/lib/gateway/adapters/openai-compatible.ts`):

| Variable | Default | Covers |
| --- | --- | --- |
| `GATEWAY_CONNECT_TIMEOUT_MS` | 10 000 | TCP/TLS connect budget for lightweight `/models` health probes (not chat headers) |
| `GATEWAY_TTFB_TIMEOUT_MS` | 12 000 | Response headers and first SSE frame |
| `GATEWAY_TOTAL_TIMEOUT_MS` | 24 000 | Whole request, shared across failover attempts |
| `GATEWAY_STREAM_IDLE_TIMEOUT_MS` | 12 000 | Gap between streamed chunks |
| `GATEWAY_DEFAULT_TIMEOUT_MS` | 24 000 | Per-adapter ceiling |

The shared budget intentionally stays under the ~30 s at which this site's
Netlify function is terminated, so the gateway always returns its own structured
504/502 instead of the platform's generic 502. Each attempt is clamped to the
remaining budget and no new attempt starts after the deadline.

Chat requests wait for response headers under `GATEWAY_TTFB_TIMEOUT_MS`; there is no
separate short connect deadline that can abort a healthy but queued upstream. All stages are
clamped to the remaining request budget; a timeout is reported as 504 with
`code: "upstream_timeout"` (and `stream_interrupted` if content had already started).

## Local / development backends

### OmniRoute ([cheaper-inference/OmniRoute](https://github.com/cheaper-inference/OmniRoute))

- Registered whenever `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY` are set
- Typical local base: `http://localhost:20128/v1`
- Many of its `auto/*` lanes front Cloudflare Playground models driven by Playwright. If
  those lanes return HTTP 503 ("needs Playwright and its Chromium browser"), point
  `CLOUDFLARE_PLAYGROUND_CHROME_PATH` at a full desktop Chrome binary before starting
  OmniRoute — Playwright's bundled build can be fingerprint-blocked or incomplete. Example:
  `CLOUDFLARE_PLAYGROUND_CHROME_PATH=%LOCALAPPDATA%\ms-playwright\chromium-<rev>\chrome-win64\chrome.exe`.
  This is a host configuration prerequisite, not a Mabdaa setting; OmniRoute marks the
  provider unavailable until it is satisfied.

### FreeLLMAPI ([tashfeenahmed/freellmapi](https://github.com/tashfeenahmed/freellmapi))

- Registered whenever `FREELLMAPI_BASE_URL` + `FREELLMAPI_API_KEY` are set
- Typical local base: `http://localhost:3001/v1`
- Upstream README: personal experimentation, not a public production dependency

### Test adapter

- `GATEWAY_ENABLE_TEST_ADAPTER=true` — labeled `[SIMULATED]` echo only
- Only appears in the Auto pool when **no real backend** is configured; never registered
  in production

## Policy

1. Use only explicitly configured real backends.
2. No paid fallback: if Groq is not configured, no Groq route can be selected.
3. Eligible failover requires the same portable upstream ID on another real backend; never
   mid-stream switch; never Test as a silent substitute.
4. No customer quotas or rate limits. Fail closed with **502 `provider_unavailable`**
   when no backend is usable (including when every upstream rejects its configured
   credentials); never return the upstream's 401 as the customer's own auth error.
