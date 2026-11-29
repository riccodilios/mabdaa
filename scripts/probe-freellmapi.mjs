/**
 * Probe FreeLLMAPI without printing secrets.
 * Usage: FREELLMAPI_API_KEY=... node scripts/probe-freellmapi.mjs
 */
const base = process.env.FREELLMAPI_BASE_URL || "http://localhost:3001/v1";
const key = process.env.FREELLMAPI_API_KEY;
if (!key) {
  console.error("FREELLMAPI_API_KEY required");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${key}`,
  "Content-Type": "application/json",
};

async function main() {
  const modelsRes = await fetch(`${base}/models?execution_status=ready`, {
    headers,
  });
  console.log("models_status", modelsRes.status);
  const modelsBody = await modelsRes.json();
  const models = modelsBody.data ?? [];
  console.log("ready_model_count", models.length);
  console.log(
    "sample_models",
    models.slice(0, 15).map((m) => ({
      id: m.id,
      owned_by: m.owned_by,
      execution_status: m.execution_status,
    })),
  );

  const candidates = [
    "auto",
    ...models.slice(0, 5).map((m) => m.id),
  ];

  for (const model of candidates) {
    const started = Date.now();
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "user",
              content: "Reply with exactly one word: Principle",
            },
          ],
          max_tokens: 32,
          stream: false,
        }),
      });
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = { raw: text.slice(0, 200) };
      }
      const content = body?.choices?.[0]?.message?.content ?? null;
      console.log(
        JSON.stringify({
          model,
          http: res.status,
          latency_ms: Date.now() - started,
          content_preview: content ? String(content).slice(0, 120) : null,
          routed_via: res.headers.get("x-routed-via"),
          usage: body?.usage ?? null,
          error: body?.error?.message ?? null,
          real_inference: Boolean(content && !String(content).includes("[Mabdaa Test")),
        }),
      );
      if (res.ok && content) break;
    } catch (e) {
      console.log(
        JSON.stringify({
          model,
          error: e instanceof Error ? e.message : String(e),
          latency_ms: Date.now() - started,
        }),
      );
    }
  }
}

main();
