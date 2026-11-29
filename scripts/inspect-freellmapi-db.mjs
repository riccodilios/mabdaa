import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = path.join(root, "services/freellmapi/server/data/freeapi.db");
const db = new Database(dbPath, { readonly: true });

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table'")
  .all()
  .map((t) => t.name);
console.log("tables:", tables.join(", "));

for (const name of tables) {
  const cols = db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name);
  if (!cols.some((c) => /key|token|secret|hash|prefix|api/i.test(c))) continue;
  console.log(`\n[${name}] columns: ${cols.join(", ")}`);
  const rows = db.prepare(`SELECT * FROM ${name} LIMIT 8`).all();
  for (const row of rows) {
    const safe = {};
    for (const [k, v] of Object.entries(row)) {
      const sensitive = /secret|hash|password|token|apiKey|api_key|keyValue|plaintext/i.test(k);
      if (sensitive && typeof v === "string" && v.length > 4) {
        safe[k] = `SET(len=${v.length},prefix=${v.slice(0, 8)}…)`;
      } else if (typeof v === "string" && v.length > 100) {
        safe[k] = `${v.slice(0, 60)}…`;
      } else {
        safe[k] = v;
      }
    }
    console.log(JSON.stringify(safe));
  }
}
