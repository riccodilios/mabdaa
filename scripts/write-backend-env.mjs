/**
 * Upsert OMNIROUTE_* / FREELLMAPI_* into .env.local without printing secrets.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env.local");
const require = createRequire(import.meta.url);

function getFreeKey() {
  try {
    const Database = require("better-sqlite3");
    const db = new Database(
      path.join(root, "services/freellmapi/server/data/freeapi.db"),
      { readonly: true },
    );
    const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(
      "unified_api_key",
    );
    db.close();
    return row?.value || "";
  } catch (e) {
    console.error("freellmapi_key_error", String(e?.message || e));
    return "";
  }
}

function upsert(text, name, value) {
  const line = `${name}=${value}`;
  const re = new RegExp(`^${name}=.*$`, "m");
  if (re.test(text)) return text.replace(re, line);
  const base = text.endsWith("\n") ? text : text + "\n";
  return base + line + "\n";
}

const freeKey = getFreeKey();
const omniKey = process.env.OMNIROUTE_API_KEY || "";

let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
content = upsert(content, "OMNIROUTE_BASE_URL", "http://localhost:20128/v1");
if (omniKey) content = upsert(content, "OMNIROUTE_API_KEY", omniKey);
content = upsert(content, "FREELLMAPI_BASE_URL", "http://localhost:3001/v1");
if (freeKey) content = upsert(content, "FREELLMAPI_API_KEY", freeKey);
content = upsert(content, "GATEWAY_ENABLE_TEST_ADAPTER", "true");
if (!/^MABDAA_DEV_API_KEY=/m.test(content) && process.env.MABDAA_DEV_API_KEY) {
  content = upsert(content, "MABDAA_DEV_API_KEY", process.env.MABDAA_DEV_API_KEY);
}
fs.writeFileSync(envPath, content);

for (const name of [
  "OMNIROUTE_BASE_URL",
  "OMNIROUTE_API_KEY",
  "FREELLMAPI_BASE_URL",
  "FREELLMAPI_API_KEY",
  "GATEWAY_ENABLE_TEST_ADAPTER",
  "MABDAA_DEV_API_KEY",
]) {
  const m = content.match(new RegExp(`^${name}=(.*)$`, "m"));
  if (!m) console.log(`${name}=MISSING`);
  else if (name.includes("KEY")) console.log(`${name}=set(len=${m[1].length})`);
  else console.log(`${name}=${m[1]}`);
}
