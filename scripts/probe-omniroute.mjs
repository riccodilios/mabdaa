/**
 * Probe OmniRoute without printing the API key.
 * Usage: OMNIROUTE_API_KEY=... node scripts/probe-omniroute.mjs [model...]
 */
const base = process.env.OMNIROUTE_BASE_URL || "http://localhost:20128/v1";
const key = process.env.OMNIROUTE_API_KEY;
if (!key) {
  console.error("OMNIROUTE_API_KEY required");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${key}`,
  "Content-Type": "application/json",
};

async function complete(model, stream = false) {
  const started = Date.now();
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: "user", content: "Reply with exactly one word: Principle" },
      ],
      max_tokens: 64,
      stream,
    }),
  });

  if (stream) {
    const text = await res.text();
    const chunks = text
      .split("\n")
      .filter((l) => l.startsWith("data: ") && !l.includes("[DONE]"))
      .map((l) => {
        try {
          return JSON.parse(l.slice(6));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const content = chunks
      .map((c) => c?.choices?.[0]?.delta?.content ?? "")
      .join("");
    return {
      model,
      http: res.status,
      latency_ms: Date.now() - started,
      content_preview: content ? content.slice(0, 160) : null,
      provider: res.headers.get("x-omniroute-provider"),
      resolved_model: res.headers.get("x-omniroute-model"),
      stream_chunks: chunks.length,
      real_inference: Boolean(content && !content.includes("[Mabdaa Test")),
      error: res.ok ? null : text.slice(0, 300),
    };
  }

  const body = await res.json().catch(() => ({}));
  const content = body?.choices?.[0]?.message?.content ?? null;
  return {
    model,
    http: res.status,
    latency_ms: Date.now() - started,
    content_preview: content ? String(content).slice(0, 160) : null,
    provider: res.headers.get("x-omniroute-provider"),
    resolved_model: res.headers.get("x-omniroute-model"),
    usage: body?.usage ?? null,
    error: body?.error?.message ?? null,
    real_inference: Boolean(content && !String(content).includes("[Mabdaa Test")),
  };
}

async function main() {
  const modelsRes = await fetch(`${base}/models`, { headers });
  console.log("models_status", modelsRes.status);
  const modelsBody = await modelsRes.json().catch(() => ({}));
  const models = modelsBody.data ?? [];
  console.log("model_count", models.length);

  const preferred = [
    "cfp/meta/llama-3.1-8b-instruct-fp8",
    "cfp/zai-org/glm-4.7-flash",
    "cfp/openai/gpt-oss-20b",
    "horde/google/gemma-4-31b",
    "horde/aphrodite/TheDrummer/Cydonia-24B-v4.3",
    "auto/best-free",
    "auto",
  ];
  const fromArgs = process.argv.slice(2);
  const available = new Set(models.map((m) => m.id));
  const candidates =
    fromArgs.length > 0
      ? fromArgs
      : [
          ...preferred.filter((id) => available.has(id) || id.startsWith("auto")),
          ...models
            .filter((m) => String(m.id).startsWith("cfp/") || String(m.id).startsWith("horde/"))
            .slice(0, 6)
            .map((m) => m.id),
        ];

  console.log("candidates", candidates);

  let success = null;
  for (const model of [...new Set(candidates)]) {
    try {
      const result = await complete(model, false);
      console.log(JSON.stringify(result));
      if (result.http < 400 && result.real_inference) {
        success = result;
        const streamResult = await complete(model, true);
        console.log(JSON.stringify({ stream_test: streamResult }));
        break;
      }
    } catch (e) {
      console.log(
        JSON.stringify({
          model,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  }

  if (!success) {
    console.log("NO_REAL_INFERENCE");
    process.exit(2);
  }
  console.log("SUCCESS_MODEL", success.model);
}

main();
