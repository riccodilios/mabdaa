/**
 * Prove Neon Postgres connectivity + schema presence without printing secrets.
 */
import { config as loadEnv } from "dotenv";
import { neon } from "@neondatabase/serverless";
import { existsSync } from "fs";

if (existsSync(".env.local")) loadEnv({ path: ".env.local" });
else loadEnv();

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("FAIL: DATABASE_URL missing");
  process.exit(1);
}

const sql = neon(url);
const started = Date.now();

try {
  const ping = await sql`select 1::int as ok, current_database() as db`;
  console.log(
    JSON.stringify({
      ping_ok: ping[0]?.ok === 1,
      database: ping[0]?.db,
      branch: process.env.NEON_BRANCH ?? null,
      latency_ms: Date.now() - started,
    }),
  );

  const tables = await sql`
    select table_name
    from information_schema.tables
    where table_schema = 'public'
      and table_type = 'BASE TABLE'
    order by table_name
  `;
  console.log(
    JSON.stringify({
      public_tables: tables.map((t) => t.table_name),
      table_count: tables.length,
    }),
  );

  // Round-trip insert/delete on a throwaway probe via users if present
  if (tables.some((t) => t.table_name === "users")) {
    const email = `neon-probe-${Date.now()}@mabdaa.local`;
    const inserted = await sql`
      insert into users (clerk_id, email, display_name)
      values (${`probe_${Date.now()}`}, ${email}, ${"Neon Probe"})
      returning id, email
    `;
    const id = inserted[0]?.id;
    const selected = await sql`select id, email from users where id = ${id}`;
    await sql`delete from users where id = ${id}`;
    console.log(
      JSON.stringify({
        crud_ok: Boolean(id && selected[0]?.email === email),
        inserted_id_present: Boolean(id),
      }),
    );
  }

  console.log("NEON_DB_OK");
} catch (e) {
  console.error("FAIL:", e instanceof Error ? e.message : String(e));
  process.exit(1);
}
