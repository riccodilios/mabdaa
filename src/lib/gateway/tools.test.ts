import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chatCompletionBodySchema,
  normalizeAssistantMessage,
  normalizeStreamChunk,
  validateCapabilitiesForModel,
  validateToolRequestShape,
} from "./tools";
import { GatewayError } from "./types";
import { OpenAICompatibleAdapter } from "./adapters/openai-compatible";
import { inferCapabilities, BASE_CAPABILITIES } from "./capabilities";
import type { CanonicalModel } from "./models";

const TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "get_weather",
      description: "Look up the weather",
      parameters: {
        type: "object",
        properties: { city: { type: "string" } },
        required: ["city"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_time",
      parameters: { type: "object", properties: {} },
    },
  },
];

function modelWith(
  overrides: Partial<CanonicalModel["capabilities"]>,
): CanonicalModel {
  return {
    canonicalId: "mabdaa/groq/openai/gpt-oss-120b",
    displayName: "gpt-oss-120b",
    provider: "groq",
    upstreamModelId: "openai/gpt-oss-120b",
    routingBackend: "groq",
    capabilities: { ...BASE_CAPABILITIES, ...overrides },
    contextLimit: null,
    tier: "free",
    enabled: true,
    available: true,
  };
}

describe("tool request schema", () => {
  it("accepts OpenAI tool definitions and tool_choice forms", () => {
    const parsed = chatCompletionBodySchema.safeParse({
      model: "mabdaa/auto",
      messages: [{ role: "user", content: "weather?" }],
      tools: TOOLS,
      tool_choice: "required",
      parallel_tool_calls: true,
    });
    expect(parsed.success).toBe(true);

    for (const choice of [
      "auto",
      "none",
      "required",
      { type: "function", function: { name: "get_weather" } },
    ]) {
      expect(
        chatCompletionBodySchema.safeParse({
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "x" }],
          tools: TOOLS,
          tool_choice: choice,
        }).success,
      ).toBe(true);
    }
  });

  it("rejects unknown tool_choice values", () => {
    const parsed = chatCompletionBodySchema.safeParse({
      model: "mabdaa/auto",
      messages: [{ role: "user", content: "x" }],
      tools: TOOLS,
      tool_choice: "always",
    });
    expect(parsed.success).toBe(false);
  });

  it("requires tool_call_id and string content on tool messages", () => {
    expect(
      chatCompletionBodySchema.safeParse({
        model: "mabdaa/auto",
        messages: [{ role: "tool", content: "42" }],
      }).success,
    ).toBe(false);

    expect(
      chatCompletionBodySchema.safeParse({
        model: "mabdaa/auto",
        messages: [
          {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_1",
                type: "function",
                function: { name: "get_weather", arguments: "{}" },
              },
            ],
          },
          { role: "tool", tool_call_id: "call_1", content: "sunny" },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects tool_choice without tools and duplicate tool names", () => {
    expect(() =>
      validateToolRequestShape({
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "x" }],
        tool_choice: "auto",
      }),
    ).toThrow(GatewayError);

    expect(() =>
      validateToolRequestShape({
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "x" }],
        tools: [TOOLS[0]!, TOOLS[0]!],
      }),
    ).toThrow(/Duplicate tool name/);
  });
});

describe("tool capability gating", () => {
  it("returns a clean 400 for a model without tool calling", () => {
    let error: unknown;
    try {
      validateCapabilitiesForModel(modelWith({ toolCalling: false }), {
        model: "x",
        messages: [{ role: "user", content: "x" }],
        tools: TOOLS,
      });
    } catch (err) {
      error = err;
    }

    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({
      status: 400,
      category: "invalid_request",
      details: { code: "unsupported_feature", param: "tools" },
    });
  });

  it("rejects streaming tool calls when only non-streaming is supported", () => {
    expect(() =>
      validateCapabilitiesForModel(
        modelWith({ toolCalling: true, streamingToolCalls: false }),
        {
          model: "x",
          messages: [{ role: "user", content: "x" }],
          tools: TOOLS,
          stream: true,
        },
      ),
    ).toThrow(/streaming tool calls/i);

    expect(() =>
      validateCapabilitiesForModel(
        modelWith({ toolCalling: true, streamingToolCalls: false }),
        {
          model: "x",
          messages: [{ role: "user", content: "x" }],
          tools: TOOLS,
          stream: false,
        },
      ),
    ).not.toThrow();
  });
});

describe("tool response normalization", () => {
  it("preserves ids, multiple calls and serializes object arguments", () => {
    const message = normalizeAssistantMessage({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: "call_a",
          type: "function",
          function: { name: "get_weather", arguments: { city: "Oslo" } },
        },
        {
          id: "call_b",
          type: "function",
          function: { name: "get_time", arguments: "{}" },
        },
      ],
    });

    expect(message.content).toBeNull();
    expect(message.tool_calls).toEqual([
      {
        id: "call_a",
        type: "function",
        function: { name: "get_weather", arguments: '{"city":"Oslo"}' },
      },
      {
        id: "call_b",
        type: "function",
        function: { name: "get_time", arguments: "{}" },
      },
    ]);
  });

  it("normalizes streaming tool-call deltas and finish_reason", () => {
    const chunk = normalizeStreamChunk({
      id: "chunk_1",
      object: "chat.completion.chunk",
      created: 1,
      model: "m",
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_a",
                type: "function",
                function: { name: "get_weather", arguments: '{"ci' },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
    });

    expect(chunk?.choices[0]?.delta.tool_calls).toEqual([
      {
        index: 0,
        id: "call_a",
        type: "function",
        function: { name: "get_weather", arguments: '{"ci' },
      },
    ]);
    expect(chunk?.choices[0]?.finish_reason).toBe("tool_calls");
  });

  it("maps legacy function_call finish_reason to tool_calls", () => {
    const chunk = normalizeStreamChunk({
      id: "c",
      created: 1,
      model: "m",
      choices: [{ index: 0, delta: {}, finish_reason: "function_call" }],
    });
    expect(chunk?.choices[0]?.finish_reason).toBe("tool_calls");
  });
});

describe("capability inference", () => {
  it("does not invent tool calling from a model name alone", () => {
    const caps = inferCapabilities({
      backend: "omniroute",
      upstreamId: "meta/llama-3.3-70b",
      raw: {},
    });
    expect(caps.toolCalling).toBe(false);
    expect(caps.streamingToolCalls).toBe(false);
  });

  it("honors explicit upstream metadata", () => {
    const caps = inferCapabilities({
      backend: "omniroute",
      upstreamId: "some/model",
      raw: { supported_parameters: ["tools", "tool_choice", "stream"] },
    });
    expect(caps.toolCalling).toBe(true);
    expect(caps.streamingToolCalls).toBe(true);
  });

  it("enables family inference only for opted-in adapters", () => {
    const off = inferCapabilities({
      backend: "freellmapi",
      upstreamId: "meta/llama-3.3-70b",
      raw: {},
    });
    const on = inferCapabilities({
      backend: "groq",
      upstreamId: "meta/llama-3.3-70b",
      raw: {},
      familyToolInference: true,
    });
    expect(off.toolCalling).toBe(false);
    expect(on.toolCalling).toBe(true);
    expect(on.streamingToolCalls).toBe(true);
  });

  it("never advertises non-chat models as text/tool models", () => {
    const caps = inferCapabilities({
      backend: "omniroute",
      upstreamId: "openai/text-embedding-3-small",
      raw: {},
    });
    expect(caps.text).toBe(false);
    expect(caps.toolCalling).toBe(false);
  });
});

describe("OpenAI-compatible adapter tool passthrough", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function captureFetch(
    response: unknown,
    opts: { status?: number; headers?: Record<string, string> } = {},
  ) {
    const calls: Array<{ url: string; body: Record<string, unknown> | null }> = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(url),
        body:
          typeof init?.body === "string"
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : null,
      });
      return new Response(JSON.stringify(response), {
        status: opts.status ?? 200,
        headers: {
          "content-type": "application/json",
          ...(opts.headers ?? {}),
        },
      });
    }) as typeof fetch;
    return calls;
  }

  function adapter() {
    return new OpenAICompatibleAdapter({
      type: "groq",
      name: "groq",
      baseUrl: "https://example.invalid/openai/v1",
      apiKey: "test-key",
    });
  }

  it("forwards tools, tool_choice and parallel_tool_calls upstream", async () => {
    const calls = captureFetch({
      id: "cmpl_1",
      created: 1,
      model: "openai/gpt-oss-120b",
      choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }],
    });

    await adapter().chatCompletion({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "weather?" }],
      tools: TOOLS,
      tool_choice: { type: "function", function: { name: "get_weather" } },
      parallel_tool_calls: true,
    });

    const sent = calls[0]!.body!;
    expect(sent.tools).toEqual(TOOLS);
    expect(sent.tool_choice).toEqual({
      type: "function",
      function: { name: "get_weather" },
    });
    expect(sent.parallel_tool_calls).toBe(true);
    expect(sent.stream).toBe(false);
  });

  it("returns provider tool calls unchanged in shape", async () => {
    captureFetch({
      id: "cmpl_2",
      created: 1,
      model: "openai/gpt-oss-120b",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_9",
                type: "function",
                function: { name: "get_weather", arguments: '{"city":"Oslo"}' },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    const result = await adapter().chatCompletion({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "weather?" }],
      tools: TOOLS,
    });

    expect(result.choices[0]?.message.tool_calls).toEqual([
      {
        id: "call_9",
        type: "function",
        function: { name: "get_weather", arguments: '{"city":"Oslo"}' },
      },
    ]);
    expect(result.choices[0]?.finish_reason).toBe("tool_calls");
    expect(result.choices[0]?.message.content).toBeNull();
  });

  it("maps an upstream tool rejection to a clean unsupported_feature error", async () => {
    captureFetch(
      { error: { message: "tools are not supported for this model", code: "unsupported" } },
      { status: 400 },
    );

    let error: unknown;
    try {
      await adapter().chatCompletion({
        model: "openai/gpt-oss-120b",
        messages: [{ role: "user", content: "x" }],
        tools: TOOLS,
      });
    } catch (err) {
      error = err;
    }

    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({
      status: 400,
      category: "invalid_request",
      details: { code: "unsupported_feature", param: "tools" },
    });
  });

  it("never retries an upstream 400 tool rejection at the adapter layer", async () => {
    const calls = captureFetch(
      { error: { message: "function calling unsupported" } },
      { status: 422 },
    );
    await expect(
      adapter().chatCompletion({
        model: "openai/gpt-oss-120b",
        messages: [{ role: "user", content: "x" }],
        tools: TOOLS,
      }),
    ).rejects.toBeInstanceOf(GatewayError);
    expect(calls).toHaveLength(1);
  });

  it("emits streaming tool-call deltas with stable ids", async () => {
    const sse = [
      'data: {"id":"c1","created":1,"model":"m","choices":[{"index":0,"delta":{"role":"assistant","tool_calls":[{"index":0,"id":"call_7","type":"function","function":{"name":"get_weather","arguments":""}}]},"finish_reason":null}]}',
      'data: {"id":"c1","created":1,"model":"m","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"city\\":\\"Oslo\\"}"}}]},"finish_reason":null}]}',
      'data: {"id":"c1","created":1,"model":"m","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}',
      "data: [DONE]",
      "",
    ].join("\n\n");

    globalThis.fetch = (async () =>
      new Response(sse, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      })) as typeof fetch;

    const chunks = [];
    for await (const chunk of adapter().streamChatCompletion({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "x" }],
      tools: TOOLS,
      stream: true,
    })) {
      chunks.push(chunk);
    }

    expect(chunks[0]?.choices[0]?.delta.tool_calls?.[0]).toMatchObject({
      index: 0,
      id: "call_7",
      function: { name: "get_weather" },
    });
    expect(chunks[1]?.choices[0]?.delta.tool_calls?.[0]?.function?.arguments).toBe(
      '{"city":"Oslo"}',
    );
    expect(chunks[2]?.choices[0]?.finish_reason).toBe("tool_calls");
  });
});
