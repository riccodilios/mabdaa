import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import OpenAI from "openai";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { resetCircuits } from "./circuit";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

/**
 * End-to-end contract test: the official OpenAI Node SDK talks HTTP to the
 * Mabdaa route handlers, which in turn talk to a fake OpenAI-compatible
 * upstream. Nothing inside the gateway is mocked, so this validates the real
 * wire format (SSE frames, error bodies, tool calls, headers).
 */

const DEV_KEY = "mabdaa_dev_sdk_test";

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks).toString("utf8");
}

function nodeHeadersToWeb(headers: IncomingMessage["headers"]): Headers {
  const out = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (!value) continue;
    out.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  return out;
}

describe("OpenAI Node SDK compatibility", () => {
  let server: ReturnType<typeof createServer>;
  let baseURL: string;
  let client: OpenAI;
  let upstreamCalls: Array<Record<string, unknown>>;
  let omniChatAttempts: number;

  beforeAll(async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    process.env.MABDAA_DEV_API_KEY = DEV_KEY;
    process.env.FREELLMAPI_API_KEY = "fake-upstream-key";
    process.env.OMNIROUTE_API_KEY = "fake-omni-key";
    // Deliberately enable legacy throttling knobs to prove the API routes
    // never rate limit customers, regardless of environment leftovers.
    process.env.MABDAA_RATE_LIMIT_ENABLED = "true";
    process.env.MABDAA_RATE_LIMIT_WINDOW_MS = "60000";
    process.env.MABDAA_ACCOUNT_RATE_LIMIT_RPM = "2";
    process.env.MABDAA_IP_RATE_LIMIT_RPM = "0";
    process.env.MABDAA_GLOBAL_RATE_LIMIT_RPM = "0";
    process.env.GATEWAY_ENABLE_TEST_ADAPTER = "false";
    process.env.GATEWAY_MAX_ATTEMPTS = "2";
    process.env.GATEWAY_BACKEND_PRIORITY = "freellmapi,omniroute";
    delete process.env.DATABASE_URL;
    delete process.env.GROQ_API_KEY;
    delete process.env.OMNIROUTE_BASE_URL;
    resetEnvCache();
    resetCircuits();
    upstreamCalls = [];
    omniChatAttempts = 0;

    server = createServer(
      async (req: IncomingMessage, res: ServerResponse) => {
        const url = req.url ?? "/";
        const method = req.method ?? "GET";

        // ---- Fake OpenAI-compatible upstream -----------------------------
        if (url.startsWith("/upstream/v1/models") && method === "GET") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              object: "list",
              data: [
                {
                  id: "auto:fast",
                  name: "Fake Fast Lane",
                  owned_by: "fake",
                  execution_status: "ready",
                  supported_parameters: [
                    "tools",
                    "tool_choice",
                    "parallel_tool_calls",
                    "stream",
                  ],
                },
                {
                  id: "no-tools/model",
                  name: "Fake No Tools",
                  owned_by: "fake",
                  execution_status: "ready",
                },
                {
                  id: "auth-rejected",
                  name: "Fake Auth Rejected",
                  owned_by: "fake",
                  execution_status: "ready",
                },
              ],
            }),
          );
          return;
        }

        // Fake OmniRoute: lists a fast model but rejects its configured
        // credentials on inference, exactly like the broken production backend.
        if (url.startsWith("/upstream-omni/v1/models") && method === "GET") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              object: "list",
              data: [
                {
                  id: "auto:fast",
                  name: "Fake Omni Fast",
                  owned_by: "omni",
                  execution_status: "ready",
                  supported_parameters: [
                    "tools",
                    "tool_choice",
                    "parallel_tool_calls",
                    "stream",
                  ],
                },
              ],
            }),
          );
          return;
        }

        if (url.startsWith("/upstream-omni/v1/chat/completions") && method === "POST") {
          await readBody(req);
          omniChatAttempts += 1;
          res.writeHead(401, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              error: { code: "AUTH_002", message: "Invalid API key" },
            }),
          );
          return;
        }

        if (url.startsWith("/upstream/v1/chat/completions") && method === "POST") {
          const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
          upstreamCalls.push(body);
          if (body.model === "auth-rejected") {
            res.writeHead(401, { "content-type": "application/json" });
            res.end(
              JSON.stringify({
                error: { message: "Invalid API key", type: "authentication_error" },
              }),
            );
            return;
          }
          const wantsTools = Array.isArray(body.tools) && body.tools.length > 0;

          const toolCallPayload = {
            id: "chatcmpl-upstream",
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: String(body.model ?? "auto:fast"),
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_weather_1",
                      type: "function",
                      function: {
                        name: "get_weather",
                        arguments: '{"city":"Oslo"}',
                      },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
            usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
          };

          if (body.stream === true) {
            res.writeHead(200, {
              "content-type": "text/event-stream",
              "x-routed-via": "fake-provider",
            });
            const frames = wantsTools
              ? [
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [
                      {
                        index: 0,
                        delta: {
                          role: "assistant",
                          tool_calls: [
                            {
                              index: 0,
                              id: "call_weather_1",
                              type: "function",
                              function: { name: "get_weather", arguments: "" },
                            },
                          ],
                        },
                        finish_reason: null,
                      },
                    ],
                  },
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [
                      {
                        index: 0,
                        delta: {
                          tool_calls: [
                            { index: 0, function: { arguments: '{"city":"Oslo"}' } },
                          ],
                        },
                        finish_reason: null,
                      },
                    ],
                  },
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
                  },
                ]
              : [
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [
                      {
                        index: 0,
                        delta: { role: "assistant", content: "" },
                        finish_reason: null,
                      },
                    ],
                  },
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [
                      {
                        index: 0,
                        delta: { content: "hello " },
                        finish_reason: null,
                      },
                    ],
                  },
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [
                      { index: 0, delta: { content: "world" }, finish_reason: null },
                    ],
                  },
                  {
                    id: "chatcmpl-stream",
                    created: 1,
                    model: "auto:fast",
                    choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
                  },
                ];

            for (const frame of frames) {
              res.write(`data: ${JSON.stringify(frame)}\n\n`);
            }
            res.write("data: [DONE]\n\n");
            res.end();
            return;
          }

          res.writeHead(200, {
            "content-type": "application/json",
            "x-routed-via": "fake-provider",
          });
          res.end(
            JSON.stringify(
              wantsTools
                ? toolCallPayload
                : {
                    ...toolCallPayload,
                    choices: [
                      {
                        index: 0,
                        message: { role: "assistant", content: "hello from fake" },
                        finish_reason: "stop",
                      },
                    ],
                  },
            ),
          );
          return;
        }

        // ---- Mabdaa public API --------------------------------------------
        const { POST: chatPOST } = await import(
          "@/app/api/v1/chat/completions/route"
        );
        const { GET: modelsGET } = await import("@/app/api/v1/models/route");

        let handler: ((r: Request) => Promise<Response>) | null = null;
        if (url === "/v1/chat/completions" && method === "POST") handler = chatPOST;
        if (url.startsWith("/v1/models") && method === "GET") handler = modelsGET;

        if (!handler) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "not found" } }));
          return;
        }

        const webRequest = new Request(`http://127.0.0.1${url}`, {
          method,
          headers: nodeHeadersToWeb(req.headers),
          body: method === "POST" ? await readBody(req) : undefined,
        });

        const webResponse = await handler(webRequest);
        const headers: Record<string, string> = {};
        webResponse.headers.forEach((value, key) => {
          headers[key] = value;
        });
        res.writeHead(webResponse.status, headers);
        if (!webResponse.body) {
          res.end();
          return;
        }
        const reader = webResponse.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
        res.end();
      },
    );

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    process.env.FREELLMAPI_BASE_URL = `http://127.0.0.1:${port}/upstream/v1`;
    process.env.OMNIROUTE_BASE_URL = `http://127.0.0.1:${port}/upstream-omni/v1`;
    resetEnvCache();

    client = new OpenAI({
      apiKey: DEV_KEY,
      baseURL: `http://127.0.0.1:${port}/v1`,
      maxRetries: 0,
    });
  }, 30_000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("completes a non-streaming chat through mabdaa/auto", async () => {
    const { data, response } = await client.chat.completions
      .create({
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      })
      .withResponse();

    expect(data.choices[0]?.message.content).toBe("hello from fake");
    expect(data.model).toBe("mabdaa/auto");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toMatch(/[0-9a-f-]{36}/);
    // No customer rate-limit headers are ever emitted.
    expect(response.headers.get("x-ratelimit-limit")).toBeNull();
    expect(response.headers.get("x-ratelimit-remaining")).toBeNull();
  });

  it("fails over to another provider when one rejects its own credentials", async () => {
    const previousPriority = process.env.GATEWAY_BACKEND_PRIORITY;
    process.env.GATEWAY_BACKEND_PRIORITY = "omniroute,freellmapi";
    resetEnvCache();
    resetCircuits();
    omniChatAttempts = 0;

    try {
      const { data } = await client.chat.completions
        .create({
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
        })
        .withResponse();

      expect(data.choices[0]?.message.content).toBe("hello from fake");
      expect(data.model).toBe("mabdaa/auto");
      expect(omniChatAttempts).toBe(1);
    } finally {
      process.env.GATEWAY_BACKEND_PRIORITY = previousPriority;
      resetEnvCache();
    }
  });

  it("maps an upstream credential rejection to 502 provider_unavailable, never invalid_api_key", async () => {
    let failure: unknown;
    try {
      await client.chat.completions.create({
        model: "mabdaa/freellmapi/auth-rejected",
        messages: [{ role: "user", content: "hi" }],
      });
    } catch (err) {
      failure = err;
    }

    const apiError = failure as {
      status?: number;
      code?: string;
      type?: string;
      message?: string;
    };
    expect(apiError.status).toBe(502);
    expect(apiError.code).toBe("provider_unavailable");
    expect(apiError.type).toBe("server_error");
    expect(String(apiError.message)).not.toMatch(/invalid api key/i);
  });

  it("streams an SSE completion the SDK can iterate", async () => {
    const stream = await client.chat.completions.create({
      model: "mabdaa/auto",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
    });

    let content = "";
    let finish: string | null = null;
    for await (const chunk of stream) {
      content += chunk.choices[0]?.delta?.content ?? "";
      if (chunk.choices[0]?.finish_reason) {
        finish = chunk.choices[0].finish_reason;
      }
    }

    expect(content).toBe("hello world");
    expect(finish).toBe("stop");
  });

  it("round-trips tool definitions and tool calls", async () => {
    const tools: OpenAI.Chat.ChatCompletionTool[] = [
      {
        type: "function",
        function: {
          name: "get_weather",
          description: "Weather lookup",
          parameters: {
            type: "object",
            properties: { city: { type: "string" } },
            required: ["city"],
          },
        },
      },
    ];

    const completion = await client.chat.completions.create({
      model: "mabdaa/auto",
      messages: [{ role: "user", content: "weather in Oslo?" }],
      tools,
      tool_choice: "required",
    });

    const call = completion.choices[0]?.message.tool_calls?.[0];
    expect(call?.id).toBe("call_weather_1");
    expect(call?.type).toBe("function");
    if (call?.type !== "function") throw new Error("expected a function call");
    expect(call.function.name).toBe("get_weather");
    expect(JSON.parse(call.function.arguments)).toEqual({ city: "Oslo" });
    expect(completion.choices[0]?.finish_reason).toBe("tool_calls");

    // The upstream actually received the OpenAI tool fields.
    const sent = upstreamCalls.at(-1)!;
    expect(sent.tools).toEqual(tools);
    expect(sent.tool_choice).toBe("required");
  });

  it("returns streamed tool-call deltas to the SDK", async () => {
    const stream = await client.chat.completions.create({
      model: "mabdaa/auto",
      messages: [{ role: "user", content: "weather?" }],
      tools: [
        {
          type: "function",
          function: { name: "get_weather", parameters: { type: "object" } },
        },
      ],
      stream: true,
    });

    let toolName = "";
    let args = "";
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.tool_calls?.[0];
      if (delta?.function?.name) toolName += delta.function.name;
      if (delta?.function?.arguments) args += delta.function.arguments;
    }

    expect(toolName).toBe("get_weather");
    expect(JSON.parse(args)).toEqual({ city: "Oslo" });
  });

  it("rejects tools on an incapable model with a real HTTP 400", async () => {
    await expect(
      client.chat.completions.create({
        model: "mabdaa/freellmapi/no-tools/model",
        messages: [{ role: "user", content: "x" }],
        tools: [
          {
            type: "function",
            function: { name: "get_weather", parameters: { type: "object" } },
          },
        ],
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: "unsupported_feature",
      param: "tools",
      type: "invalid_request_error",
    });
  });

  it("rejects an unknown model with a clean JSON 404", async () => {
    let error: unknown;
    try {
      await client.chat.completions.create({
        model: "mabdaa/freellmapi/does-not-exist",
        messages: [{ role: "user", content: "x" }],
      });
    } catch (err) {
      error = err;
    }

    const apiError = error as { status?: number; code?: string; error?: unknown };
    expect(apiError.status).toBe(404);
    expect(apiError.code).toBe("model_not_found");
    expect(JSON.stringify(error)).not.toMatch(/stack|at .*route\.ts/i);
  });

  it("rejects malformed bodies before touching a provider", async () => {
    const before = upstreamCalls.length;
    await expect(
      client.chat.completions.create({
        model: "",
        messages: [{ role: "user", content: "x" }],
      }),
    ).rejects.toMatchObject({ status: 400, type: "invalid_request_error" });
    expect(upstreamCalls.length).toBe(before);
  });

  it("lists models with accurate tool capability metadata", async () => {
    const list = await client.models.list();
    const ids = list.data.map((m) => m.id);
    expect(ids).toContain("mabdaa/auto");

    const auto = list.data.find((m) => m.id === "mabdaa/auto") as unknown as {
      supported_parameters: string[];
      mabdaa: { capabilities: Record<string, boolean> };
    };
    expect(auto.supported_parameters).toContain("tools");
    expect(auto.mabdaa.capabilities.toolCalling).toBe(true);

    const noTools = list.data.find(
      (m) => m.id === "mabdaa/freellmapi/no-tools/model",
    ) as unknown as {
      supported_parameters: string[];
      mabdaa: { capabilities: Record<string, boolean> };
    };
    expect(noTools.supported_parameters).not.toContain("tools");
    expect(noTools.mabdaa.capabilities.toolCalling).toBe(false);
  });

  it("rejects invalid credentials with the standard error body", async () => {
    const anonymous = new OpenAI({
      apiKey: "not-a-mabdaa-key",
      baseURL: client.baseURL,
      maxRetries: 0,
    });

    await expect(
      anonymous.chat.completions.create({
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      }),
    ).rejects.toMatchObject({
      status: 401,
      type: "authentication_error",
      code: "invalid_api_key",
    });
  });

  it("never rate limits API keys even when legacy env flags are enabled", async () => {
    resetRateLimitsForTests();
    // MABDAA_ACCOUNT_RATE_LIMIT_RPM is already 2 from beforeAll; the route
    // must ignore it and allow every request with no limit headers.
    for (let i = 0; i < 5; i++) {
      const { response } = await client.chat.completions
        .create({
          model: "mabdaa/auto",
          messages: [{ role: "user", content: `request ${i}` }],
        })
        .withResponse();
      expect(response.status).toBe(200);
      expect(response.headers.get("x-ratelimit-limit")).toBeNull();
      expect(response.headers.get("retry-after")).toBeNull();
    }
  });
});
