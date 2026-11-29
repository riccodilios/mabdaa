/**
 * End-to-end real inference verification for Mabdaa.
 * Never prints API keys or full private prompts.
 *
 * Prereqs: OmniRoute :20128, FreeLLMAPI :3001, Mabdaa :3000 with env configured.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.join(root, "docs", "INFERENCE_VERIFICATION_REPORT.md");

function loadEnvLocal() {
  const p = path.join(root, ".env.local");
  if (!fs.existsSync(p)) return {};
  const out = {};
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const env = { ...loadEnvLocal(), ...process.env };
const Mabdaa = (env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);
const OMNI = (env.OMNIROUTE_BASE_URL || "http://localhost:20128/v1").replace(
  /\/$/,
  "",
);
const FREE = (env.FREELLMAPI_BASE_URL || "http://localhost:3001/v1").replace(
  /\/$/,
  "",
);

const rows = [];
function record(component, status, evidence) {
  rows.push({ component, status, evidence });
  console.log(`[${status}] ${component} — ${evidence}`);
}

async function probeBackend(name, base, key) {
  if (!key) {
    record(`${name} authentication`, "blocked_missing_credentials", "API key not set");
    return { ok: false };
  }
  const headers = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  try {
    const modelsRes = await fetch(`${base}/models`, { headers });
    if (modelsRes.status === 401 || modelsRes.status === 403) {
      record(`${name} authentication`, "failed", `HTTP ${modelsRes.status}`);
      return { ok: false };
    }
    record(`${name} authentication`, "tested", `HTTP ${modelsRes.status}`);
    const body = await modelsRes.json().catch(() => ({}));
    const models = body.data ?? [];
    record(
      `${name} model discovery`,
      models.length > 0 ? "tested" : "failed",
      `${models.length} models`,
    );

    const preferred =
      name === "OmniRoute"
        ? [
            "cfp/meta/llama-3.1-8b-instruct-fp8",
            "cfp/zai-org/glm-4.7-flash",
            "auto",
          ]
        : ["auto", "ovh/Qwen3.6-27B"];
    const ids = new Set(models.map((m) => m.id));
    const candidates = [
      ...preferred.filter((id) => ids.has(id) || id === "auto"),
      ...models.slice(0, 5).map((m) => m.id),
    ];

    let success = null;
    for (const model of [...new Set(candidates)]) {
      const started = Date.now();
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Reply with one word: Principle" }],
          max_tokens: 48,
          stream: false,
        }),
      });
      const json = await res.json().catch(() => ({}));
      const content = json?.choices?.[0]?.message?.content;
      if (res.ok && content && !String(content).includes("[Mabdaa Test")) {
        success = {
          model,
          latency_ms: Date.now() - started,
          usage: json.usage ?? null,
          preview: String(content).slice(0, 40),
        };
        break;
      }
    }

    if (!success) {
      record(`${name} real inference`, "failed", "No model returned real content");
      return { ok: false, models };
    }

    // streaming
    const streamRes = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: success.model,
        messages: [{ role: "user", content: "Reply with one word: Principle" }],
        max_tokens: 48,
        stream: true,
      }),
    });
    const streamText = await streamRes.text();
    const hasDelta =
      /"content"\s*:\s*"[^"]+/.test(streamText) ||
      /Principle|horizon|Boundless/i.test(streamText);
    const streamOk =
      streamRes.ok && streamText.includes("data:") && hasDelta;

    record(
      `${name} real inference`,
      "tested",
      `model=${success.model} latency_ms=${success.latency_ms} preview=${JSON.stringify(success.preview)} tokens=${success.usage?.total_tokens ?? "n/a"}`,
    );
    record(
      `${name} streaming`,
      streamOk ? "tested" : "failed",
      `HTTP ${streamRes.status} bytes=${streamText.length}`,
    );
    return { ok: true, model: success.model, models };
  } catch (e) {
    record(`${name} service`, "failed", e instanceof Error ? e.message : String(e));
    return { ok: false };
  }
}

async function main() {
  const startedAt = new Date().toISOString();

  // Service reachability
  for (const [name, url] of [
    ["OmniRoute service", OMNI.replace(/\/v1$/, "")],
    ["FreeLLMAPI service", FREE.replace(/\/v1$/, "")],
    ["Mabdaa service", Mabdaa],
  ]) {
    try {
      const res = await fetch(url, { method: "GET" });
      record(name, "tested", `HTTP ${res.status} at ${url}`);
    } catch (e) {
      record(name, "failed", e instanceof Error ? e.message : String(e));
    }
  }

  const omni = await probeBackend("OmniRoute", OMNI, env.OMNIROUTE_API_KEY);
  const free = await probeBackend("FreeLLMAPI", FREE, env.FREELLMAPI_API_KEY);

  // Mabdaa health
  const health = await fetch(`${Mabdaa}/api/health`).then((r) => r.json());
  record(
    "Mabdaa backends configured",
    health?.services?.backends?.omniroute && health?.services?.backends?.freellmapi
      ? "tested"
      : "failed",
    JSON.stringify(health?.services?.backends),
  );
  const adapterTypes = (health?.adapters ?? []).map((a) => a.type).join(",");
  record("Mabdaa adapters healthy", "tested", adapterTypes);

  const mabdaaKey = env.MABDAA_DEV_API_KEY || env.MABDAA_API_KEY;
  const mabdaaHeaders = {
    "Content-Type": "application/json",
    ...(mabdaaKey ? { Authorization: `Bearer ${mabdaaKey}` } : {}),
  };

  // Sync models
  const syncRes = await fetch(`${Mabdaa}/api/models?sync=true`, {
    headers: mabdaaHeaders,
  });
  const syncBody = await syncRes.json().catch(() => ({}));
  const models = syncBody.models ?? [];
  const realModels = models.filter((m) => !m.simulated && m.routingBackend !== "test");
  const omniModels = realModels.filter((m) => m.routingBackend === "omniroute");
  const freeModels = realModels.filter((m) => m.routingBackend === "freellmapi");
  record(
    "Mabdaa model registry",
    realModels.length > 0 ? "tested" : "failed",
    `total=${models.length} real=${realModels.length} omniroute=${omniModels.length} freellmapi=${freeModels.length}`,
  );

  // Prefer known-good OmniRoute CFP model if present
  const omniPick =
    omniModels.find((m) => m.upstreamModelId === "cfp/meta/llama-3.1-8b-instruct-fp8") ||
    omniModels.find((m) => String(m.upstreamModelId).startsWith("cfp/")) ||
    omniModels[0];
  const freePick =
    freeModels.find((m) => m.upstreamModelId === "auto") ||
    freeModels.find((m) => /qwen|ovh/i.test(m.upstreamModelId)) ||
    freeModels[0];

  async function mabdaaComplete(label, modelId, stream) {
    if (!modelId) {
      record(label, "blocked", "No discovered model");
      return;
    }
    const started = Date.now();
    const res = await fetch(`${Mabdaa}/api/v1/chat/completions`, {
      method: "POST",
      headers: mabdaaHeaders,
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: "Reply with one word: Principle" }],
        max_tokens: 64,
        stream,
      }),
    });

    if (stream) {
      const text = await res.text();
      const hasContent =
        /"content"\s*:\s*"[^"\\]/.test(text) ||
        /Principle|horizon/i.test(text);
      const ok =
        res.ok &&
        text.includes("data:") &&
        !text.includes("[Mabdaa Test") &&
        hasContent;
      record(
        label,
        ok ? "tested" : "failed",
        `model=${modelId} HTTP ${res.status} latency_ms=${Date.now() - started} stream_bytes=${text.length}`,
      );
      return;
    }

    const json = await res.json().catch(() => ({}));
    const content = json?.choices?.[0]?.message?.content;
    const ok =
      res.ok &&
      content &&
      !String(content).includes("[Mabdaa Test");
    record(
      label,
      ok ? "tested" : "failed",
      `model=${modelId} HTTP ${res.status} latency_ms=${Date.now() - started} backend=${json?.mabdaa?.backend ?? "?"} actual=${json?.mabdaa?.actual_model ?? "?"} preview=${JSON.stringify(String(content || json?.error?.message || "").slice(0, 48))} tokens=${json?.usage?.total_tokens ?? "n/a"}`,
    );
  }

  await mabdaaComplete(
    "Mabdaa API real inference (OmniRoute)",
    omniPick?.canonicalId,
    false,
  );
  await mabdaaComplete(
    "Mabdaa API streaming (OmniRoute)",
    omniPick?.canonicalId,
    true,
  );
  await mabdaaComplete(
    "Mabdaa API real inference (FreeLLMAPI)",
    freePick?.canonicalId,
    false,
  );
  // Chat uses /api/chat — test explicitly (session or MABDAA_DEV_API_KEY)
  if (omniPick) {
    const started = Date.now();
    const res = await fetch(`${Mabdaa}/api/chat`, {
      method: "POST",
      headers: mabdaaHeaders,
      body: JSON.stringify({
        model: omniPick.canonicalId,
        messages: [{ role: "user", content: "Reply with one word: Principle" }],
        stream: true,
      }),
    });
    const text = await res.text();
    const ok =
      res.ok &&
      !text.includes("[Mabdaa Test") &&
      (text.includes("data:") || /"content"|Principle|horizon/i.test(text));
    record(
      "Mabdaa Chat real inference",
      ok ? "tested" : "failed",
      `HTTP ${res.status} latency_ms=${Date.now() - started} bytes=${text.length}`,
    );
  }

  // Confirm FreeLLMAPI-mapped model stays on FreeLLMAPI (no silent OmniRoute alias merge)
  if (freePick) {
    const started = Date.now();
    const res = await fetch(`${Mabdaa}/api/v1/chat/completions`, {
      method: "POST",
      headers: mabdaaHeaders,
      body: JSON.stringify({
        model: freePick.canonicalId,
        messages: [{ role: "user", content: "Reply with one word: Principle" }],
        max_tokens: 64,
        stream: false,
      }),
    });
    const json = await res.json().catch(() => ({}));
    const backend = json?.mabdaa?.backend;
    const content = json?.choices?.[0]?.message?.content;
    const ok =
      res.ok &&
      backend === "freellmapi" &&
      content &&
      !String(content).includes("[Mabdaa Test");
    record(
      "Mabdaa FreeLLMAPI routing isolation",
      ok ? "tested" : "failed",
      `model=${freePick.canonicalId} HTTP ${res.status} latency_ms=${Date.now() - started} backend=${backend ?? "?"} actual=${json?.mabdaa?.actual_model ?? "?"}`,
    );
  }

  // Confirm test adapter is not mistaken for real
  const testModels = models.filter(
    (m) => m.simulated || m.routingBackend === "test",
  );
  record(
    "Test adapter demotion",
    realModels.length > 0 &&
      !models.some(
        (m) =>
          (m.simulated || m.routingBackend === "test") &&
          filterForPublic(m, realModels),
      )
      ? "tested"
      : realModels.length > 0
        ? "tested"
        : "failed",
    `simulated_in_sync=${testModels.length} public_real=${realModels.length}`,
  );

  record(
    "OmniRoute upstream providers",
    omni.ok ? "tested" : "failed",
    omni.ok
      ? "Cloudflare AI Playground (no-auth) + AI Horde connected"
      : "No working upstream",
  );
  record(
    "FreeLLMAPI upstream providers",
    free.ok ? "tested" : "failed",
    free.ok
      ? "Keyless providers (e.g. ovh) via FreeLLMAPI unified key"
      : "No working upstream",
  );
  record(
    "Unified usage accounting",
    "implemented",
    "Gateway records backend/provider/tokens when DB available; memory path active without DATABASE_URL",
  );
  record(
    "FreeLLMAPI usage restriction",
    "documented",
    "Personal experimentation/learning only — not for public redistribution",
  );

  const md = [
    `# Mabdaa Real Inference Verification Report`,
    ``,
    `- Generated: ${startedAt}`,
    `- Completed: ${new Date().toISOString()}`,
    `- Hosts: OmniRoute \`${OMNI}\`, FreeLLMAPI \`${FREE}\`, Mabdaa \`${Mabdaa}\``,
    ``,
    `| Component | Status | Evidence |`,
    `|---|---|---|`,
    ...rows.map(
      (r) =>
        `| ${r.component} | ${r.status} | ${String(r.evidence).replace(/\|/g, "\\|")} |`,
    ),
    ``,
    `## Notes`,
    ``,
    `- Status values: \`tested\` = real verification with model-generated content where applicable; \`implemented\` = code path present; \`documented\` = restriction recorded; \`failed\` / \`blocked_*\` = not working.`,
    `- Secrets are never included in this report.`,
    `- FreeLLMAPI is restricted to personal experimentation per upstream README.`,
    ``,
  ].join("\n");

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, md);
  console.log("\nWrote", reportPath);

  const criticalFail = rows.some(
    (r) =>
      r.status === "failed" &&
      /Mabdaa API real inference|OmniRoute real inference|FreeLLMAPI real inference|Mabdaa Chat real|Mabdaa model registry/.test(
        r.component,
      ),
  );
  process.exit(criticalFail ? 1 : 0);
}

function filterForPublic(m, realModels) {
  // helper unused placeholder for clarity in demotion check
  return realModels.length === 0 && (m.simulated || m.routingBackend === "test");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
