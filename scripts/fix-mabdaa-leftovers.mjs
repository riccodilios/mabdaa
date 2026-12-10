import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const files = [
  "src/app/globals.css",
  "src/app/page.tsx",
  "src/app/docs/page.tsx",
  "src/app/developers/page.tsx",
  "src/components/chat/markdown.tsx",
  "src/components/chat/message-list.tsx",
  "src/lib/gateway/adapters/test.ts",
  "src/app/api/v1/account/route.ts",
  "src/app/api/v1/usage/route.ts",
  "README.md",
  "docs/API.md",
  "docs/ARCHITECTURE.md",
  "docs/DEPLOYMENT.md",
  "docs/ROUTING.md",
  "docs/INFERENCE_VERIFICATION_REPORT.md",
  "drizzle.config.ts",
  "scripts/verify-real-inference.mjs",
];

const pairs = [
  ["AFAQ_API_KEY", "MABDAA_API_KEY"],
  ["afaq-grid-bg", "mabdaa-grid-bg"],
  ["afaq-noise", "mabdaa-noise"],
  ["animate-afaq-fade-up-delay-2", "animate-mabdaa-fade-up-delay-2"],
  ["animate-afaq-fade-up-delay", "animate-mabdaa-fade-up-delay"],
  ["animate-afaq-fade-up", "animate-mabdaa-fade-up"],
  ["animate-afaq-pulse-soft", "animate-mabdaa-pulse-soft"],
  ["@keyframes afaq-fade-up", "@keyframes mabdaa-fade-up"],
  ["@keyframes afaq-pulse-soft", "@keyframes mabdaa-pulse-soft"],
  ["animation: afaq-fade-up", "animation: mabdaa-fade-up"],
  ["animation: afaq-pulse-soft", "animation: mabdaa-pulse-soft"],
  [".prose-afaq", ".prose-mabdaa"],
  ["prose-afaq", "prose-mabdaa"],
  ["afaq-test", "mabdaa-test"],
  ['"afaq.account"', '"mabdaa.account"'],
  ['"afaq.usage"', '"mabdaa.usage"'],
  ["`afaq_`", "`mabdaa_`"],
  ["afaq.fallback_backend", "mabdaa.fallback_backend"],
  ["docker build -t afaq", "docker build -t mabdaa"],
  ["-p 3000:3000 afaq", "-p 3000:3000 mabdaa"],
  ["localhost:5432/afaq", "localhost:5432/mabdaa"],
  ["env.AFAQ_API_KEY", "env.MABDAA_API_KEY"],
  ["key `afaq-gateway`", "key `mabdaa-gateway`"],
];

for (const f of files) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  let t = fs.readFileSync(p, "utf8");
  const o = t;
  for (const [a, b] of pairs) t = t.split(a).join(b);
  if (t !== o) {
    fs.writeFileSync(p, t, "utf8");
    console.log("fixed", f);
  }
}
