import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import type { StreamChunk } from "../types";
import { OpenAICompatibleAdapter } from "./openai-compatible";

const ENV_KEYS = [
  "GATEWAY_CONNECT_TIMEOUT_MS",
  "GATEWAY_TTFB_TIMEOUT_MS",
  "GATEWAY_TOTAL_TIMEOUT_MS",
  "GATEWAY_STREAM_IDLE_TIMEOUT_MS",
] as const;

describe("OpenAICompatibleAdapter timeout stages", () => {
  const original = new Map<string, string | undefined>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let server: ReturnType<typeof createServer> | null = null;

  beforeEach(() => {
    for (const key of ENV_KEYS) original.set(key, process.env[key]);
    // A short connect budget and a normal TTFB budget model production: the
    // connect budget must not abort a chat request that is waiting for headers.
    process.env.GATEWAY_CONNECT_TIMEOUT_MS = "20";
    process.env.GATEWAY_TTFB_TIMEOUT_MS = "1500";
    process.env.GATEWAY_TOTAL_TIMEOUT_MS = "4000";
    process.env.GATEWAY_STREAM_IDLE_TIMEOUT_MS = "1500";
    resetEnvCache();
  });

  afterEach(async () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    for (const key of ENV_KEYS) {
      const value = original.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    original.clear();
    resetEnvCache();
  });

  async function start(
    handler: (req: IncomingMessage, res: ServerResponse) => void,
  ): Promise<OpenAICompatibleAdapter> {
    server = createServer(handler);
    await new Promise<void>((resolve) =>
      server!.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as AddressInfo;
    return new OpenAICompatibleAdapter({
      type: "freellmapi",
      name: "FreeLLMAPI",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      apiKey: "test-key",
    });
  }

  function delayed(
    ms: number,
    respond: (res: ServerResponse) => void,
  ): (req: IncomingMessage, res: ServerResponse) => void {
    return (_req, res) => {
      const timer = setTimeout(() => respond(res), ms);
      timers.add(timer);
    };
  }

  it("waits for slow non-streaming headers under the TTFB budget", async () => {
    const adapter = await start(
      delayed(120, (res) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: "chatcmpl-slow",
            created: 1,
            model: "free-router",
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: "slow ok" },
                finish_reason: "stop",
              },
            ],
          }),
        );
      }),
    );

    const result = await adapter.chatCompletion({
      model: "free-router",
      messages: [{ role: "user", content: "hi" }],
    });

    expect(result.choices[0]?.message.content).toBe("slow ok");
  });

  it("waits for slow streaming headers under the TTFB budget", async () => {
    const adapter = await start(
      delayed(120, (res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl-stream",
            created: 1,
            model: "free-router",
            choices: [
              {
                index: 0,
                delta: { content: "slow stream" },
                finish_reason: null,
              },
            ],
          })}\n\n`,
        );
        res.write("data: [DONE]\n\n");
        res.end();
      }),
    );

    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.streamChatCompletion({
      model: "free-router",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
    })) {
      chunks.push(chunk);
    }

    const text = chunks
      .flatMap((chunk) => chunk.choices.map((choice) => choice.delta.content ?? ""))
      .join("");
    expect(text).toBe("slow stream");
  });

  it("still times out response headers that exceed the TTFB budget", async () => {
    process.env.GATEWAY_TTFB_TIMEOUT_MS = "120";
    resetEnvCache();
    const adapter = await start(
      delayed(1000, (res) => {
        if (!res.writableEnded) {
          res.writeHead(200, { "content-type": "application/json" });
          res.end("{}");
        }
      }),
    );

    await expect(
      adapter.chatCompletion({
        model: "free-router",
        messages: [{ role: "user", content: "hi" }],
      }),
    ).rejects.toMatchObject({ status: 504, category: "timeout" });
  });
});
