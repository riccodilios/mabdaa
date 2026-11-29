# Mabdaa Public API

Base URL: `{NEXT_PUBLIC_MABDAA_API_URL}` (default `http://localhost:3000/v1`)

Auth: `Authorization: Bearer mabdaa_<prefix>_<secret>`

## Endpoints

### POST /v1/chat/completions

OpenAI-compatible chat completions. Supports `stream: true` (SSE).

### GET /v1/models

Returns enabled models for the authenticated customer (canonical Mabdaa IDs).

### GET /v1/usage

Usage totals and quota snapshot.

### GET /v1/account

Account plan, role, remaining quota.

## Errors

Normalized OpenAI-style:

```json
{ "error": { "message": "...", "type": "auth|quota|...", "code": "..." } }
```

## SDK example

```typescript
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.MABDAA_API_KEY,
  baseURL: process.env.NEXT_PUBLIC_MABDAA_API_URL,
});
```
