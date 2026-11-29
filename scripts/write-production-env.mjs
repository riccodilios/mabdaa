import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1);
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function esc(v) {
  if (/[\s#"']/.test(v) || v.includes("\n")) return JSON.stringify(v);
  return v;
}

const localPath = path.join(root, ".env.local");
const local = parseEnv(fs.readFileSync(localPath, "utf8"));

const prod = { ...local };

// Never set NODE_ENV — Netlify/npm skip devDependencies when set at install.
delete prod.NODE_ENV;
prod.NEXT_PUBLIC_APP_URL = "https://mabdaa.netlify.app";
prod.NEXT_PUBLIC_MABDAA_API_URL = "https://mabdaa.netlify.app/v1";
prod.NEXT_PUBLIC_CLERK_SIGN_IN_URL = "/sign-in";
prod.NEXT_PUBLIC_CLERK_SIGN_UP_URL = "/sign-up";
prod.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL = "/app";
prod.NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL = "/app";
prod.NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL = "/app";
prod.NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL = "/app";
prod.GATEWAY_ENABLE_TEST_ADAPTER = "false";
prod.GATEWAY_DEFAULT_TIMEOUT_MS = "55000";
prod.DEFAULT_DAILY_TOKEN_LIMIT = prod.DEFAULT_DAILY_TOKEN_LIMIT || "50000";
prod.DEFAULT_MONTHLY_TOKEN_LIMIT = prod.DEFAULT_MONTHLY_TOKEN_LIMIT || "500000";
prod.DEFAULT_DAILY_REQUEST_LIMIT = prod.DEFAULT_DAILY_REQUEST_LIMIT || "50";
prod.DEFAULT_MONTHLY_REQUEST_LIMIT =
  prod.DEFAULT_MONTHLY_REQUEST_LIMIT || "1000";
prod.DEFAULT_RATE_LIMIT_RPM = prod.DEFAULT_RATE_LIMIT_RPM || "10";
prod.MABDAA_GLOBAL_DAILY_REQUEST_LIMIT =
  prod.MABDAA_GLOBAL_DAILY_REQUEST_LIMIT || "2000";
prod.MABDAA_GLOBAL_DAILY_TOKEN_LIMIT =
  prod.MABDAA_GLOBAL_DAILY_TOKEN_LIMIT || "500000";

// Strip local-only / dangerous production values
delete prod.MABDAA_DEV_API_KEY;
delete prod.FILE_STORAGE_DIR;
delete prod.OMNIROUTE_BASE_URL;
delete prod.OMNIROUTE_API_KEY;
delete prod.FREELLMAPI_BASE_URL;
delete prod.FREELLMAPI_API_KEY;

if (!prod.MABDAA_SUPER_ADMIN_CLERK_IDS) {
  prod.MABDAA_SUPER_ADMIN_CLERK_IDS = "";
}
if (!prod.GROQ_API_KEY) {
  prod.GROQ_API_KEY = "";
}

const order = [
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_MABDAA_API_URL",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "CLERK_SECRET_KEY",
  "NEXT_PUBLIC_CLERK_SIGN_IN_URL",
  "NEXT_PUBLIC_CLERK_SIGN_UP_URL",
  "NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL",
  "NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL",
  "NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL",
  "NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL",
  "MABDAA_SUPER_ADMIN_CLERK_IDS",
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "NEON_BRANCH",
  "NEON_BRANCH_ID",
  "NEON_FUNCTION_HOST_SUFFIX",
  "GROQ_API_KEY",
  "GATEWAY_DEFAULT_TIMEOUT_MS",
  "GATEWAY_ENABLE_TEST_ADAPTER",
  "DEFAULT_DAILY_TOKEN_LIMIT",
  "DEFAULT_MONTHLY_TOKEN_LIMIT",
  "DEFAULT_DAILY_REQUEST_LIMIT",
  "DEFAULT_MONTHLY_REQUEST_LIMIT",
  "DEFAULT_RATE_LIMIT_RPM",
  "MABDAA_GLOBAL_DAILY_REQUEST_LIMIT",
  "MABDAA_GLOBAL_DAILY_TOKEN_LIMIT",
  "FILE_MAX_SIZE_BYTES",
];

const lines = [
  "# Mabdaa — Netlify production env (Site settings → Environment variables → Import)",
  "# Site URL: https://mabdaa.netlify.app",
  "# Required: GROQ_API_KEY from https://console.groq.com (free tier).",
  "# Do NOT set OMNIROUTE_*/FREELLMAPI_*/NODE_ENV/MABDAA_DEV_API_KEY on Netlify.",
  "# Do NOT mark NEXT_PUBLIC_* / limits as secrets (scanner false positives).",
  "",
];

const seen = new Set();
for (const k of order) {
  if (!(k in prod)) continue;
  lines.push(`${k}=${esc(prod[k])}`);
  seen.add(k);
}
for (const [k, v] of Object.entries(prod)) {
  if (seen.has(k)) continue;
  if (
    k.startsWith("OMNIROUTE_") ||
    k.startsWith("FREELLMAPI_") ||
    k === "MABDAA_DEV_API_KEY"
  ) {
    continue;
  }
  lines.push(`${k}=${esc(v)}`);
}
lines.push("");

fs.writeFileSync(path.join(root, ".env.production"), lines.join("\n"), "utf8");

console.log(
  `Wrote .env.production (${Object.keys(prod).length} keys). GROQ_API_KEY set: ${Boolean(prod.GROQ_API_KEY)}`,
);
