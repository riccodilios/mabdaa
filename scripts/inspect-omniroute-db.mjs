import Database from "better-sqlite3";
import path from "path";
import os from "os";

const dbPath = path.join(os.homedir(), ".omniroute", "storage.sqlite");
const db = new Database(dbPath, { readonly: true });
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table'")
  .all()
  .map((t) => t.name);
console.log("tables:", tables.join(", "));
for (const name of tables) {
  if (!/key|token|provider|connection|credential|endpoint/i.test(name)) continue;
  const cols = db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name);
  console.log(`\n[${name}]`, cols.join(", "));
  const rows = db.prepare(`SELECT * FROM ${name} LIMIT 5`).all();
  for (const row of rows) {
    const safe = {};
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === "string" && /key|secret|token|password|hash/i.test(k) && v.length > 6) {
        safe[k] = `SET(len=${v.length},prefix=${JSON.stringify(v.slice(0, 10))})`;
      } else if (typeof v === "string" && v.length > 100) {
        safe[k] = v.slice(0, 80) + "…";
      } else {
        safe[k] = v;
      }
    }
    console.log(JSON.stringify(safe));
  }
}
