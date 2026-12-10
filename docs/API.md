# Mabdaa Public API

Base URL: `{NEXT_PUBLIC_MABDAA_API_URL}` (default `http://localhost:3000/v1`)

Auth: `Authorization: Bearer mabdaa_<prefix>_<secret>`
Development only: `Authorization: Bearer <MABDAA_DEV_API_KEY>` (ignored when `NODE_ENV=production`).

All endpoints are OpenAI-compatible and return `X-Request-Id`. The same value appears in
`error.request_id` when a request fails.

## Endpoints

### POST /v1/chat/completions

OpenAI-compatible chat completions. `stream: true` returns SSE frames terminated by
`data: [DONE]`.

Supported body fields: `model`, `messages`, `stream`, `temperature`, `max_tokens`,
`max_completion_tokens`, `top_p`, `presence_penalty`, `frequency_penalty`, `stop`,
`seed`, `response_format`, `user`, `tools`, `tool_choice`, `parallel_tool_calls`.

`mabdaa/auto` (alias `auto`) routes across every healthy configured backend. An explicit
model only fails over to the same portable upstream ID on another backend; it is never
replaced by a different model.

#### Tool calling

OpenAI-style function tools are supported end to end:

```json
{
  "model": "mabdaa/auto",
  "messages": [{ "role": "user", "content": "Weather in Oslo?" }],
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "get_weather",
        "description": "Look up current weather",
        "parameters": {
          "type": "object",
          "properties": { "city": { "type": "string" } },
          "required": ["city"]
        }
      }
    }
  ],
  "tool_choice": "required"
}
```

- `tool_choice`: `"auto"`, `"none"`, `"required"` or `{"type":"function","function":{"name":"..."}}`.
- Multiple calls are preserved; every call has a stable `id` and string `arguments`.
- Follow up with `{"role":"tool","tool_call_id":"<id>","content":"..."}`.
- Streaming emits `delta.tool_calls[]` fragments; `finish_reason` becomes `tool_calls`.
- A model that does not declare tool support returns HTTP 400
  (`code: "unsupported_feature"`, `param: "tools"`). Tools are never simulated and
  capability flags are never flipped to true to make a request pass.

### GET /v1/models

Returns the models available to the authenticated customer, including `mabdaa/auto`.

Each entry includes `supported_parameters` and a `mabdaa.capabilities` object. Capability
flags come from upstream metadata and verified per-backend knowledge. `toolCalling` is only
true when the model genuinely supports OpenAI-style tools. `mabdaa/auto` reports the union
of its eligible pool, so a tools request is only routed to capable models.

### GET /v1/usage

Usage totals and quota snapshot.

### GET /v1/account

Account plan, role, remaining quota.

## Errors

Every failure uses one OpenAI-compatible envelope — no stack traces, credentials, raw
upstream payloads or Zod issue arrays:

```json
{
  "error": {
    "message": "The selected model does not support tool calling.",
    "type": "invalid_request_error",
    "param": "tools",
    "code": "unsupported_feature",
    "request_id": "0f9c…"
  }
}
```

| Status | `type` | Typical `code` |
| --- | --- | --- |
| 400 | `invalid_request_error` | `invalid_request`, `invalid_json`, `unsupported_feature` |
| 401 | `authentication_error` | `invalid_api_key` |
| 403 | `permission_error` | `permission_denied` |
| 404 | `invalid_request_error` | `model_not_found` |
| 429 | `rate_limit_error` | `rate_limit_exceeded`, `quota_exceeded`, `upstream_rate_limited` |
| 502 | `server_error` | `provider_unavailable`, `upstream_error`, `stream_interrupted` |
| 503 | `server_error` | `service_unavailable`, `auth_unavailable` |
| 504 | `server_error` | `upstream_timeout` |

Retry only on 502/503/504 and 429. Do not retry 400/401/403/404.

When every Auto candidate fails, a vanished upstream is reported as **502
`provider_unavailable`**, not 404: the caller asked for any working model, not a specific
id. An explicit model that the caller named keeps its truthful **404 `model_not_found`**.
Upstream throttling across all candidates is **429 `upstream_rate_limited`** with
`Retry-After`, never a customer quota error.

### Operational diagnostics

`GET /api/health` (no auth on the local/dev instance) reports `services.backends`,
per-backend `circuits`, and `modelHealth` — `{ failures, coolingMs }` per
`backend:model` for models currently being de-prioritised in the Auto pool. It contains no
credentials or prompts and performs only deduped `GET /models` probes, never billable
inference.

### Rate limits

Limits are fixed-window (default 60 s) and enforced per API key, per account, per IP and
globally, as configured by the operator. Metering applies to inference traffic
(`POST /v1/chat/completions` and `POST /api/chat`); read-only metadata endpoints
(`/v1/models`, `/v1/usage`, `/v1/account`) return only `X-Request-Id`. Successful
inference responses include:

```
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 59
X-RateLimit-Reset: 1765400460   # Unix seconds when the window resets
X-RateLimit-Scope: api_key      # api_key | account | ip | global
```

A rejected request returns HTTP 429 with `Retry-After` in seconds plus the same
`X-RateLimit-*` headers. Wait at least `Retry-After` (or until `X-RateLimit-Reset`) before
retrying, and prefer exponential backoff with jitter for batches.

Upstream provider quotas are separate: when every upstream is throttling, the gateway
answers 429 with `code: "upstream_rate_limited"`. That is not a customer limit and should
be retried later, not treated as an account ban.

### Streaming errors

Failover happens only before the first content chunk, so an outage returns a real HTTP
status with the normal JSON body. Once content has started, a provider failure is sent as
a final SSE frame and generation is never restarted:

```
data: {"error":{"message":"The upstream stream was interrupted after content was delivered.","type":"server_error","code":"stream_interrupted","param":null,"request_id":"…"}}
```

## SDK example

```typescript
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.MABDAA_API_KEY,
  baseURL: process.env.NEXT_PUBLIC_MABDAA_API_URL,
});

const completion = await client.chat.completions.create({
  model: "mabdaa/auto",
  messages: [{ role: "user", content: "Hello" }],
  tools: [
    {
      type: "function",
      function: {
        name: "get_weather",
        parameters: {
          type: "object",
          properties: { city: { type: "string" } },
          required: ["city"],
        },
      },
    },
  ],
});

const stream = await client.chat.completions.create({
  model: "mabdaa/auto",
  messages: [{ role: "user", content: "Stream this" }],
  stream: true,
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
}
```

The official `openai` Node client is covered by `src/lib/gateway/sdk-compat.test.ts`,
which runs the real route handlers against a fake upstream over HTTP.
