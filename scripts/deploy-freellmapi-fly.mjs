/**
 * EXPERIMENTAL / NOT USED FOR PRODUCTION.
 *
 * Mabdaa production uses Netlify + Groq (see docs/PROVIDERS.md).
 * This script remains only for optional local FreeLLMAPI hosting experiments.
 * Do not point Netlify FREELLMAPI_* at Fly for public production.
 */
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serviceDir = path.join(root, "services", "freellmapi");
const appName = process.env.FLY_APP_NAME || "mabdaa-freellmapi";

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd || serviceDir,
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ...opts.env },
  });
  if (r.status !== 0) {
    process.exit(r.status ?? 1);
  }
}

function fly(args, opts) {
  run("flyctl", args, opts);
}

if (!fs.existsSync(path.join(serviceDir, "Dockerfile"))) {
  console.error("Missing services/freellmapi — clone FreeLLMAPI there first.");
  process.exit(1);
}

const who = spawnSync("flyctl", ["auth", "whoami"], {
  encoding: "utf8",
  shell: true,
});
if (who.status !== 0) {
  console.error("Not logged in. Run: flyctl auth login");
  process.exit(1);
}

console.log("Logged in as:", (who.stdout || "").trim());

// Ensure app exists
const apps = spawnSync("flyctl", ["apps", "list", "--json"], {
  encoding: "utf8",
  shell: true,
});
let hasApp = false;
try {
  const list = JSON.parse(apps.stdout || "[]");
  hasApp = list.some((a) => a.Name === appName || a.name === appName);
} catch {
  /* ignore */
}

if (!hasApp) {
  fly(["apps", "create", appName, "--org", "personal"]);
}

// Volume for SQLite (idempotent-ish)
const vols = spawnSync(
  "flyctl",
  ["volumes", "list", "-a", appName, "--json"],
  { encoding: "utf8", shell: true },
);
let hasVol = false;
try {
  const list = JSON.parse(vols.stdout || "[]");
  hasVol = list.some(
    (v) => (v.Name || v.name) === "freellmapi_data",
  );
} catch {
  /* ignore */
}
if (!hasVol) {
  fly([
    "volumes",
    "create",
    "freellmapi_data",
    "--region",
    "iad",
    "--size",
    "1",
    "-a",
    appName,
    "-y",
  ]);
}

// Secrets
const enc =
  process.env.ENCRYPTION_KEY ||
  crypto.randomBytes(32).toString("hex");
fly(["secrets", "set", `ENCRYPTION_KEY=${enc}`, "-a", appName]);

fly(["deploy", "--ha=false", "-a", appName]);

console.log(`
Deployed: https://${appName}.fly.dev
API base for Mabdaa/Netlify: https://${appName}.fly.dev/v1

Next:
  1. Open https://${appName}.fly.dev and create the first admin account
  2. Create a unified API key in the dashboard
  3. Set Netlify env:
       FREELLMAPI_BASE_URL=https://${appName}.fly.dev/v1
       FREELLMAPI_API_KEY=<your key>
       (clear OMNIROUTE_* for free-tier)
`);
