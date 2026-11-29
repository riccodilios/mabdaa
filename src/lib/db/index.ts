import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";
import { isDatabaseConfigured, getEnv } from "@/lib/env";

export type Database = NeonHttpDatabase<typeof schema>;

let dbInstance: Database | null = null;

/**
 * Lazy Neon HTTP client + Drizzle (safe for Next.js build time).
 * Uses the pooled `DATABASE_URL` from `neon deploy` / `neon env pull`.
 * Prefer `DATABASE_URL_UNPOOLED` only for migrations (see drizzle.config.ts).
 */
export function getDb(): Database {
  if (dbInstance) return dbInstance;
  if (!isDatabaseConfigured()) {
    throw new Error(
      "DATABASE_URL is not configured. Run `neon deploy` or set DATABASE_URL.",
    );
  }
  const sql = neon(getEnv().DATABASE_URL!);
  dbInstance = drizzle(sql, { schema });
  return dbInstance;
}

export function tryGetDb(): Database | null {
  if (!isDatabaseConfigured()) return null;
  try {
    return getDb();
  } catch {
    return null;
  }
}

/** Lightweight connectivity probe against Neon Postgres. */
export async function pingDatabase(): Promise<{
  ok: boolean;
  latencyMs: number;
  branch?: string;
  error?: string;
}> {
  const started = Date.now();
  if (!isDatabaseConfigured()) {
    return { ok: false, latencyMs: 0, error: "DATABASE_URL not configured" };
  }
  try {
    const env = getEnv();
    const sql = neon(env.DATABASE_URL!);
    const rows = await sql`select 1::int as ok`;
    const ok = Array.isArray(rows) && Number(rows[0]?.ok) === 1;
    return {
      ok,
      latencyMs: Date.now() - started,
      branch: env.NEON_BRANCH,
      error: ok ? undefined : "unexpected ping response",
    };
  } catch (e) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export { schema };
