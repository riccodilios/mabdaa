# Security

- Server-side authorization for `/app`, `/admin`, and mutating APIs
- API keys: high-entropy generation, SHA-256 hashes, prefix lookup, constant-time compare
- Plaintext keys shown once; never logged
- Zod validation on public request bodies
- XSS-safe Markdown rendering (no raw HTML passthrough)
- Secrets only in environment variables
- Admin views never display credential values
- Quota checks with optimistic concurrency on request counters
- Ownership checks on conversations (user_id scoped queries)
- Error responses sanitized (no stack traces to clients)

Before shared public inference: verify FreeLLMAPI disclaimer and each free-tier provider’s ToS.
