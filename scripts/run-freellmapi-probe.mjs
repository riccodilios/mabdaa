import Database from "better-sqlite3";
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new Database(
  path.join(root, "services/freellmapi/server/data/freeapi.db"),
  { readonly: true },
);
const row = db
  .prepare("SELECT value FROM settings WHERE key = ?")
  .get("unified_api_key");
if (!row?.value) {
  console.error("No unified_api_key in FreeLLMAPI settings");
  process.exit(1);
}

const env = {
  ...process.env,
  FREELLMAPI_API_KEY: row.value,
  FREELLMAPI_BASE_URL: "http://localhost:3001/v1",
};
const result = spawnSync(process.execPath, [path.join(root, "scripts/probe-freellmapi.mjs")], {
  env,
  encoding: "utf8",
  cwd: root,
});
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
process.exit(result.status ?? 1);
