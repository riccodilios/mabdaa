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

const rename = {
  NEXT_PUBLIC_MABDAA_API_URL: "NEXT_PUBLIC_MABDAA_API_URL",
  MABDAA_DEV_API_KEY: "MABDAA_DEV_API_KEY",
  MABDAA_SUPER_ADMIN_CLERK_IDS: "MABDAA_SUPER_ADMIN_CLERK_IDS",
};

const prod = { ...local };
for (const [from, to] of Object.entries(rename)) {
  if (from in prod) {
    prod[to] = prod[from];
    delete prod[from];
  }
}

// Never set NODE_ENV here — Netlify/npm skip devDependencies when NODE_ENV=production at install.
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
delete prod.MABDAA_DEV_API_KEY;
delete prod.FILE_STORAGE_DIR;

if (!prod.GATEWAY_DEFAULT_TIMEOUT_MS) {
  prod.GATEWAY_DEFAULT_TIMEOUT_MS = "120000";
}
if (!prod.MABDAA_SUPER_ADMIN_CLERK_IDS) {
  prod.MABDAA_SUPER_ADMIN_CLERK_IDS = "";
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
  "OMNIROUTE_BASE_URL",
  "OMNIROUTE_API_KEY",
  "FREELLMAPI_BASE_URL",
  "FREELLMAPI_API_KEY",
  "GATEWAY_DEFAULT_TIMEOUT_MS",
  "GATEWAY_ENABLE_TEST_ADAPTER",
  "DEFAULT_DAILY_TOKEN_LIMIT",
  "DEFAULT_MONTHLY_TOKEN_LIMIT",
  "DEFAULT_DAILY_REQUEST_LIMIT",
  "DEFAULT_MONTHLY_REQUEST_LIMIT",
  "DEFAULT_RATE_LIMIT_RPM",
  "FILE_MAX_SIZE_BYTES",
];

const lines = [
  "# Mabdaa — Netlify production env (Site settings → Environment variables → Import)",
  "# Site URL: https://mabdaa.netlify.app",
  "# OMNIROUTE_BASE_URL / FREELLMAPI_BASE_URL MUST be public HTTPS URLs Netlify can reach.",
  "# localhost / 127.0.0.1 will fail with \"fetch failed\" on every chat request.",
  "# Do NOT set NODE_ENV. Do NOT mark BASE_URL / NEXT_PUBLIC_* / limits as secrets (scanner false positives).",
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
  lines.push(`${k}=${esc(v)}`);
}
lines.push("");

fs.writeFileSync(path.join(root, ".env.production"), lines.join("\n"), "utf8");

let localText = fs.readFileSync(localPath, "utf8");
for (const [from, to] of Object.entries(rename)) {
  localText = localText.replace(new RegExp(`^${from}=`, "gm"), `${to}=`);
}
fs.writeFileSync(localPath, localText, "utf8");

console.log(
  `Wrote .env.production (${Object.keys(prod).length} keys). Updated .env.local renames.`,
);
console.log(Object.keys(prod).sort().join(", "));
