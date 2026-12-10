#!/usr/bin/env node
/**
 * Apply one of the hand-written SQL files in `drizzle/` to the configured
 * database.
 *
 * The repository ships plain SQL rather than a drizzle-kit journal, so
 * `drizzle-kit migrate` has nothing to replay. These files are written to be
 * idempotent (`CREATE TABLE IF NOT EXISTS`, ...), which makes this safe to run
 * on every deploy.
 *
 * Usage:
 *   node scripts/apply-sql.mjs drizzle/0001_rate_limits.sql
 *
 * Set DATABASE_URL_UNPOOLED (preferred) or DATABASE_URL first, e.g. via
 * .env.local, which this script loads automatically.
 */
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import { existsSync, readFileSync } from "fs";
import { resolve, sep } from "path";

config({ path: existsSync(".env.local") ? ".env.local" : ".env" });

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/apply-sql.mjs drizzle/<file>.sql");
  process.exit(1);
}

const absolute = resolve(file);
const drizzleDir = resolve("drizzle") + sep;
if (!absolute.startsWith(drizzleDir)) {
  console.error("Refusing to run SQL outside drizzle/.");
  process.exit(1);
}
if (!existsSync(absolute)) {
  console.error(`Not found: ${file}`);
  process.exit(1);
}

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL_UNPOOLED or DATABASE_URL.");
  process.exit(1);
}

// The Neon HTTP driver accepts a single statement per call, so split on
// statement terminators and strip line comments first.
const statements = readFileSync(absolute, "utf8")
  .replace(/--[^\n]*/g, "")
  .split(/;\s*(?:\r?\n|$)/)
  .map((statement) => statement.trim())
  .filter(Boolean);

const sql = neon(url);
for (const statement of statements) {
  await sql.query(`${statement};`);
  const label = statement.split("\n")[0].replace(/\s+/g, " ").slice(0, 80);
  console.log(`ok: ${label}`);
}
console.log(`Applied ${statements.length} statement(s) from ${file}.`);
