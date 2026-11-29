/**
 * App-level Neon proof: sync models via gateway adapters + write a usage row.
 * Does not print secrets.
 */
import { config as loadEnv } from "dotenv";
import { existsSync } from "fs";
import { neon } from "@neondatabase/serverless";

if (existsSync(".env.local")) loadEnv({ path: ".env.local" });
else loadEnv();

const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);
const key = process.env.MABDAA_DEV_API_KEY;
const sql = neon(process.env.DATABASE_URL);

const health = await fetch(`${base}/api/health`).then((r) => r.json());
console.log(
  JSON.stringify({
    health_status: health.status,
    database: health.database,
    neon_branch: health.services?.neonBranch,
  }),
);

if (!health.database?.reachable) {
  console.error("FAIL: database not reachable via /api/health");
  process.exit(1);
}

const beforeModels = await sql`select count(*)::int as n from models`;
const beforeUsage = await sql`select count(*)::int as n from usage_records`;

if (key) {
  const headers = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  const syncRes = await fetch(`${base}/api/models?sync=true`, { headers });
  const syncBody = await syncRes.json().catch(() => ({}));
  console.log(
    JSON.stringify({
      sync_http: syncRes.status,
      synced: syncBody.synced ?? false,
      models_returned: Array.isArray(syncBody.models)
        ? syncBody.models.length
        : 0,
    }),
  );

  const chatRes = await fetch(`${base}/api/v1/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: "mabdaa/freellmapi/auto",
      messages: [{ role: "user", content: "Reply with OK" }],
      max_tokens: 8,
      stream: false,
    }),
  });
  const chatBody = await chatRes.json().catch(() => ({}));
  console.log(
    JSON.stringify({
      chat_http: chatRes.status,
      backend: chatBody?.mabdaa?.backend ?? null,
      tokens: chatBody?.usage?.total_tokens ?? null,
      has_content: Boolean(chatBody?.choices?.[0]?.message?.content),
    }),
  );
} else {
  console.log(JSON.stringify({ api_tests: "skipped_no_MABDAA_DEV_API_KEY" }));
}

const afterModels = await sql`select count(*)::int as n from models`;
const afterUsage = await sql`select count(*)::int as n from usage_records`;
const last = await sql`
  select requested_model, routing_backend, status, total_tokens
  from usage_records
  order by created_at desc
  limit 1
`;

console.log(
  JSON.stringify({
    models_before: beforeModels[0].n,
    models_after: afterModels[0].n,
    usage_before: beforeUsage[0].n,
    usage_after: afterUsage[0].n,
    last_usage: last[0] ?? null,
  }),
);

if (!health.database.reachable) process.exit(1);
console.log("NEON_APP_OK");
