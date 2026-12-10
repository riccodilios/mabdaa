import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  "services",
  ".neon",
  "uploads",
  "coverage",
]);

const EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".md",
  ".json",
  ".toml",
  ".example",
  ".html",
]);

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else {
      const ext = path.extname(ent.name);
      if (EXT.has(ext) || ent.name === ".env.example") out.push(p);
    }
  }
  return out;
}

/** Ordered replacements — longer / more specific first. */
const REPLACEMENTS = [
  ["NEXT_PUBLIC_MABDAA_API_URL", "NEXT_PUBLIC_MABDAA_API_URL"],
  ["MABDAA_SUPER_ADMIN_CLERK_IDS", "MABDAA_SUPER_ADMIN_CLERK_IDS"],
  ["MABDAA_DEV_API_KEY", "MABDAA_DEV_API_KEY"],
  ["users.mabdaa.local", "users.mabdaa.local"],
  ["dev-token@mabdaa.local", "dev-token@mabdaa.local"],
  ["mabdaa_dev_local_only", "mabdaa_dev_local_only"],
  ["Bearer mabdaa_", "Bearer mabdaa_"],
  ["mabdaa-test/", "mabdaa-test/"],
  ["mabdaa/auto", "mabdaa/auto"],
  ["mabdaa/test", "mabdaa/test"],
  ["`mabdaa/", "`mabdaa/"],
  ['"mabdaa/', '"mabdaa/'],
  ["'mabdaa/", "'mabdaa/"],
  ["mabdaa/${", "mabdaa/${"],
  ["owned_by: \"afaq\"", 'owned_by: "mabdaa"'],
  ['owned_by: "mabdaa"', 'owned_by: "mabdaa"'],
  ["startsWith(\"afaq_\")", 'startsWith("mabdaa_")'],
  ["startsWith('mabdaa_')", "startsWith('mabdaa_')"],
  ['KEY_PREFIX = "mabdaa"', 'KEY_PREFIX = "mabdaa"'],
  ["KEY_PREFIX = 'mabdaa'", "KEY_PREFIX = 'mabdaa'"],
  ["--color-mabdaa-", "--color-mabdaa-"],
  ["--mabdaa-", "--mabdaa-"],
  [".mabdaa-", ".mabdaa-"],
  ["result.mabdaa", "result.mabdaa"],
  ["response.mabdaa", "response.mabdaa"],
  ["res.mabdaa", "res.mabdaa"],
  ["mabdaa?:", "mabdaa?:"],
  ["mabdaa: {", "mabdaa: {"],
  ["  mabdaa:", "  mabdaa:"],
  ["Mabdaa (", "Mabdaa ("],
  ["Mabdaa ", "Mabdaa "],
  [" Mabdaa", " Mabdaa"],
  ["\"Mabdaa\"", '"Mabdaa"'],
  ["'Mabdaa'", "'Mabdaa'"],
  ["product: \"Mabdaa\"", 'product: "Mabdaa"'],
  ["مبدأ", "مبدأ"],
  ["Principle", "Principle"],
  ['"name": "mabdaa"', '"name": "mabdaa"'],
  ["# Mabdaa", "# Mabdaa"],
  ["the Mabdaa", "the Mabdaa"],
  ["an Mabdaa", "a Mabdaa"],
  ["Mabdaa.", "Mabdaa."],
  ["Mabdaa,", "Mabdaa,"],
  ["Mabdaa:", "Mabdaa:"],
  ["Mabdaa/", "Mabdaa/"],
  ["Mabdaa)", "Mabdaa)"],
  ["(Mabdaa", "(Mabdaa"],
  ["`mabdaa`", "`mabdaa`"],
  ["mabdaa_prefixed", "mabdaa_prefixed"],
  ["mabdaa_ prefixed", "mabdaa_ prefixed"],
  ["generates mabdaa_", "generates mabdaa_"],
  ["mabdaa_ prefix", "mabdaa_ prefix"],
  ["format: mabdaa_", "format: mabdaa_"],
  ["Format: mabdaa_", "Format: mabdaa_"],
  ["Local routing backends (cloned separately; not part of the Mabdaa deploy)", "Local routing backends (cloned separately; not part of the Mabdaa deploy)"],
];

const files = walk(root);
let changed = 0;
for (const file of files) {
  let text = fs.readFileSync(file, "utf8");
  const orig = text;
  for (const [from, to] of REPLACEMENTS) {
    if (text.includes(from)) text = text.split(from).join(to);
  }
  // Catch remaining standalone Mabdaa tokens in prose
  text = text.replace(/\bAFAQ\b/g, "Mabdaa");
  // Catch remaining afaq/ model namespace in code strings
  text = text.replace(/([`'"])afaq\//g, "$1mabdaa/");
  text = text.replace(/return `afaq\//g, "return `mabdaa/");
  if (text !== orig) {
    fs.writeFileSync(file, text, "utf8");
    changed++;
    console.log("updated", path.relative(root, file));
  }
}
console.log(`Done. ${changed} files updated.`);
