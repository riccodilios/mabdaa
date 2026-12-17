import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ChatCompletionResponse,
  InferenceAdapter,
  StreamChunk,
} from "./types";
import { GatewayError } from "./types";
import { normalizePublicError } from "./errors";
import { resetCircuits, setCooldownForTests } from "./circuit";
import { resetModelHealth } from "./model-health";
import { resetEnvCache } from "@/lib/env";

type StubModel = {
  canonicalId: string;
  displayName: string;
  provider: string;
  upstreamModelId: string;
  routingBackend: string;
  capabilities: Record<string, boolean>;
  contextLimit: null;
  tier: string;
  enabled: boolean;
  available: boolean;
};

const state = vi.hoisted(() => ({
  models: [] as StubModel[],
  adapters: new Map<string, InferenceAdapter>(),
  calls: [] as Array<{ backend: string; model: string; stream: boolean }>,
}));

vi.mock("./adapters", () => ({
  getAdapters: () => [...state.adapters.values()],
  getRealAdapters: () =>
    [...state.adapters.values()].filter((a) => a.type !== "test"),
  getAdapter: (type: string) => state.adapters.get(type) ?? null,
  hasRealInferenceConfigured: () => state.adapters.size > 0,
}));

vi.mock("./models", () => ({
  resolveModel: async (id: string) => {
    if (id === "mabdaa/auto" || id === "auto") {
      return state.models.find((m) => m.capabilities.text) ?? null;
    }
    return (
      state.models.find(
        (m) => m.canonicalId === id || m.upstreamModelId === id,
      ) ?? null
    );
  },
  listRoutableModels: async () => state.models,
  listEnabledModels: async () => state.models,
  findAlternateBackendMappings: async (model: StubModel) =>
    state.models.filter(
      (m) =>
        m.upstreamModelId === model.upstreamModelId &&
        m.routingBackend !== model.routingBackend,
    ),
}));

vi.mock("./quota", () => ({
  checkAndReserveRequest: async () => ({ allowed: true }),
  assertQuotaAllowed: () => undefined,
  consumeQuota: async () => undefined,
  getUserQuotaSummary: async () => null,
}));

vi.mock("./usage", () => ({
  recordUsage: async () => undefined,
  recordProviderEvent: async () => undefined,
  getUsageForUser: async () => [],
  aggregateUsage: async () => ({}),
}));

const { gatewayChatCompletion, gatewayStreamChatCompletion } = await import(
  "./index"
);

const auth = {
  userId: "00000000-0000-4000-8000-000000000001",
  apiKeyId: "00000000-0000-4000-8000-000000000002",
  role: "user" as const,
  plan: "free",
  source: "api" as const,
  allowedModels: ["*"],
};

const allCaps = {
  text: true,
  streaming: true,
  vision: false,
  fileInput: false,
  toolCalling: false,
  streamingToolCalls: false,
  webSearch: false,
  imageGeneration: false,
  audioInput: false,
  audioOutput: false,
  embeddings: false,
};

function model(
  backend: string,
  upstreamId: string,
  caps: Partial<typeof allCaps> = {},
): StubModel {
  return {
    canonicalId: `mabdaa/${backend}/${upstreamId}`,
    displayName: upstreamId,
    provider: backend,
    upstreamModelId: upstreamId,
    routingBackend: backend,
    capabilities: { ...allCaps, ...caps },
    contextLimit: null,
    tier: "free",
    enabled: true,
    available: true,
  };
}

function completion(modelId: string, content = "ok"): ChatCompletionResponse {
  return {
    id: `cmpl_${Math.random()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: modelId,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
  };
}

function contentChunk(text: string): StreamChunk {
  return {
    id: "chunk",
    object: "chat.completion.chunk",
    created: 1,
    model: "",
    choices: [{ index: 0, delta: { content: text }, finish_reason: null }],
  };
}

function adapter(
  type: string,
  behaviour: {
    chat?: (modelId: string) => Promise<ChatCompletionResponse>;
    stream?: (modelId: string) => AsyncGenerator<StreamChunk, void, unknown>;
  },
): InferenceAdapter {
  return {
    type: type as InferenceAdapter["type"],
    name: type,
    async healthCheck() {
      return { healthy: true, checkedAt: new Date() };
    },
    async listModels() {
      return [];
    },
    async chatCompletion(request) {
      state.calls.push({ backend: type, model: request.model, stream: false });
      if (!behaviour.chat) throw new Error(`no chat stub for ${type}`);
      return behaviour.chat(request.model);
    },
    async *streamChatCompletion(request) {
      state.calls.push({ backend: type, model: request.model, stream: true });
      if (!behaviour.stream) throw new Error(`no stream stub for ${type}`);
      yield* behaviour.stream(request.model);
    },
  };
}

function register(type: string, stub: InferenceAdapter) {
  state.adapters.set(type, stub);
}

describe("gateway failover", () => {
  beforeEach(() => {
    resetCircuits();
    resetModelHealth();
    state.models = [];
    state.adapters.clear();
    state.calls = [];
    process.env.GATEWAY_BACKEND_PRIORITY = "groq,omniroute";
    process.env.GATEWAY_FAILURE_THRESHOLD = "3";
    process.env.GATEWAY_MAX_ATTEMPTS = "3";
    resetEnvCache();
  });

  it("fails an Auto request over to the next healthy provider on 503", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("upstream unavailable", 503, "unavailable", true);
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", { chat: async (m) => completion(m, "from second") }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.model).toBe("mabdaa/auto");
    expect(result.mabdaa?.backend).toBe("omniroute");
    expect(result.mabdaa?.attempts).toBe(2);
    expect(result.choices[0]?.message.content).toBe("from second");
    expect(state.calls.map((c) => c.backend)).toEqual(["groq", "omniroute"]);
  });

  it("does not retry invalid requests", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("bad parameter", 400, "invalid_request", false, {
            param: "temperature",
          });
        },
      }),
    );
    register("omniroute", adapter("omniroute", { chat: async (m) => completion(m) }));

    await expect(
      gatewayChatCompletion({
        auth,
        request: {
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
        },
      }),
    ).rejects.toMatchObject({ status: 400, category: "invalid_request" });

    expect(state.calls).toHaveLength(1);
  });

  it("fails an Auto request over when a provider rejects its own credentials", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("Invalid API key", 401, "auth", false, {
            upstreamAuth: true,
          });
        },
      }),
    );
    register("omniroute", adapter("omniroute", { chat: async (m) => completion(m, "from second") }));

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.mabdaa?.backend).toBe("omniroute");
    expect(result.mabdaa?.attempts).toBe(2);
    expect(result.choices[0]?.message.content).toBe("from second");
    expect(state.calls.map((c) => c.backend)).toEqual(["groq", "omniroute"]);
  });

  it("never returns an upstream credential rejection as the caller's 401", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    const reject = async () => {
      throw new GatewayError("Invalid API key", 401, "auth", false, {
        upstreamAuth: true,
      });
    };
    register("groq", adapter("groq", { chat: reject }));
    register("omniroute", adapter("omniroute", { chat: reject }));

    const failure = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    }).catch((err) => err);

    expect(failure).toMatchObject({ status: 502, category: "unavailable" });
    const normalized = normalizePublicError(failure);
    expect(normalized.status).toBe(502);
    expect(normalized.body.error.type).toBe("server_error");
    expect(normalized.body.error.code).toBe("provider_unavailable");
    expect(normalized.body.error.message).not.toMatch(/invalid api key/i);
    expect(state.calls).toHaveLength(2);
  });

  it("skips every model on a backend with rejected credentials and still reaches another backend", async () => {
    // Round-robin scheduling must put the healthy backend inside the small
    // attempt budget even when the broken backend owns the top-ranked models.
    state.models = [
      model("groq", "fast-a"),
      model("groq", "fast-b"),
      model("groq", "fast-c"),
      model("omniroute", "fast-d"),
    ];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("Invalid API key", 401, "auth", false, {
            upstreamAuth: true,
          });
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", { chat: async (m) => completion(m, "healthy") }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.choices[0]?.message.content).toBe("healthy");
    expect(result.mabdaa?.backend).toBe("omniroute");
    expect(state.calls.map((c) => c.backend)).toEqual(["groq", "omniroute"]);

    // The rejected credential opened the backend circuit immediately, so the
    // next request does not waste an attempt on the broken backend.
    state.calls = [];
    const next = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi again" }],
      },
    });
    expect(next.choices[0]?.message.content).toBe("healthy");
    expect(state.calls.map((c) => c.backend)).toEqual(["omniroute"]);
  });

  it("does not spend attempt budget on candidates skipped after a credential rejection", async () => {
    state.models = [
      model("groq", "fast-a"),
      model("groq", "fast-b"),
      model("groq", "fast-c"),
      model("omniroute", "fast-x"),
      model("omniroute", "fast-y"),
    ];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("Invalid API key", 401, "auth", false, {
            upstreamAuth: true,
          });
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", {
        chat: async (m) => {
          if (m === "fast-x") {
            throw new GatewayError("busy", 503, "unavailable", true);
          }
          return completion(m, "recovered");
        },
      }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.choices[0]?.message.content).toBe("recovered");
    expect(result.mabdaa?.backend).toBe("omniroute");
    expect(result.mabdaa?.attempts).toBe(3);
    expect(state.calls.map((c) => `${c.backend}:${c.model}`)).toEqual([
      "groq:fast-a",
      "omniroute:fast-x",
      "omniroute:fast-y",
    ]);
  });

  it("keeps failing over across candidates when every backend is cooling", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("busy", 503, "unavailable", true);
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", {
        chat: async (m) => completion(m, "recovered"),
      }),
    );
    setCooldownForTests("groq", Date.now() + 30_000);
    setCooldownForTests("omniroute", Date.now() + 30_000);

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.choices[0]?.message.content).toBe("recovered");
    expect(result.mabdaa?.backend).toBe("omniroute");
    expect(state.calls.map((c) => c.backend)).toEqual(["groq", "omniroute"]);
  });

  it("prefers maintained router lanes over named fast models in Auto", async () => {
    state.models = [
      model("freellmapi", "nemotron-3.5-lightning"),
      model("freellmapi", "auto"),
      model("freellmapi", "free-router"),
    ];
    register(
      "freellmapi",
      adapter("freellmapi", {
        chat: async (m) => {
          if (m === "free-router") {
            throw new GatewayError("model vanished", 404, "not_found", false);
          }
          if (m === "auto") return completion(m, "router lane");
          throw new Error(`unexpected stale model ${m}`);
        },
      }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.choices[0]?.message.content).toBe("router lane");
    expect(state.calls.map((c) => c.model)).toEqual(["free-router", "auto"]);
  });

  it("tries the top backend's maintained lane before another backend's lane", async () => {
    // FreeLLMAPI's flaky free-router should be followed by its `auto` lane,
    // not by a different (possibly dead) backend's router lane.
    state.models = [
      model("freellmapi", "free-router"),
      model("freellmapi", "auto"),
      model("freellmapi", "nemotron-fast"),
      model("omniroute", "auto/fast"),
    ];
    register(
      "freellmapi",
      adapter("freellmapi", {
        chat: async (m) => {
          if (m === "free-router") {
            throw new GatewayError("empty completion", 502, "server_error", true);
          }
          return completion(m, "freellmapi auto");
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", { chat: async (m) => completion(m, "omniroute") }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.choices[0]?.message.content).toBe("freellmapi auto");
    expect(state.calls.map((c) => `${c.backend}:${c.model}`)).toEqual([
      "freellmapi:free-router",
      "freellmapi:auto",
    ]);
  });

  it("leads streaming Auto with the maintained auto lane over free-router", async () => {
    state.models = [
      model("freellmapi", "free-router"),
      model("freellmapi", "auto"),
    ];
    register(
      "freellmapi",
      adapter("freellmapi", {
        chat: async (m) => completion(m, m),
      }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
        stream: true,
      },
    });

    expect(result.choices[0]?.message.content).toBe("auto");
    expect(state.calls.map((c) => c.model)).toEqual(["auto"]);
  });

  it("returns one normalized 502 after every provider fails", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    const fail = async () => {
      throw new GatewayError("boom", 502, "server_error", true);
    };
    register("groq", adapter("groq", { chat: fail }));
    register("omniroute", adapter("omniroute", { chat: fail }));

    await expect(
      gatewayChatCompletion({
        auth,
        request: {
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
        },
      }),
    ).rejects.toMatchObject({ status: 502, category: "unavailable" });

    expect(state.calls).toHaveLength(2);
  });

  it("keeps an upstream throttle as 429 with Retry-After, not a customer limit", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    const throttle = async () => {
      throw new GatewayError("too many requests", 429, "rate_limit", true, {
        code: "upstream_rate_limited",
        retryAfterSeconds: 12,
      });
    };
    register("groq", adapter("groq", { chat: throttle }));
    register("omniroute", adapter("omniroute", { chat: throttle }));

    const failure = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    }).catch((err) => err);

    expect(failure).toMatchObject({ status: 429, category: "rate_limit" });
    const normalized = normalizePublicError(failure);
    expect(normalized.status).toBe(429);
    expect(normalized.body.error.type).toBe("rate_limit_error");
    expect(normalized.body.error.code).toBe("upstream_rate_limited");
    expect(normalized.retryAfterSeconds).toBe(12);
    expect(state.calls).toHaveLength(2);
  });

  it("does not surface an upstream 404 as the caller's error after Auto exhausts", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("model 'x' is not known to this horde", 404, "not_found", false);
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", {
        chat: async () => {
          throw new GatewayError("model 'y' vanished", 404, "not_found", false);
        },
      }),
    );

    const failure = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    }).catch((err) => err);

    expect(failure).toMatchObject({ status: 502, category: "unavailable" });
    const normalized = normalizePublicError(failure);
    expect(normalized.body.error.code).toBe("provider_unavailable");
    expect(normalized.body.error.message).not.toContain("horde");
    // Both candidates were attempted before giving up.
    expect(state.calls).toHaveLength(2);
  });

  it("keeps a 404 for an explicit model the caller named", async () => {
    state.models = [model("groq", "openai/gpt-oss-120b")];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("no such model", 404, "not_found", false);
        },
      }),
    );

    await expect(
      gatewayChatCompletion({
        auth,
        request: {
          model: "mabdaa/groq/openai/gpt-oss-120b",
          messages: [{ role: "user", content: "hi" }],
        },
      }),
    ).rejects.toMatchObject({ status: 404, category: "not_found" });
  });

  it("stops re-picking a model that just failed while keeping it as a fallback", async () => {
    // Two Auto candidates on the same backend: the first is dead, the second
    // works. After one request records the failure, the next request must lead
    // with the healthy id instead of repeating the same dead call.
    state.models = [
      model("omniroute", "broken-lane"),
      model("omniroute", "healthy-lane"),
    ];
    register(
      "omniroute",
      adapter("omniroute", {
        chat: async (m) => {
          if (m === "broken-lane") {
            throw new GatewayError("model vanished", 404, "not_found", false);
          }
          return completion(m, "healthy");
        },
      }),
    );

    const request = {
      model: "mabdaa/auto",
      messages: [{ role: "user" as const, content: "hi" }],
    };

    // First request: cold, alphabetical/rank order picks broken-lane first.
    const first = await gatewayChatCompletion({ auth, request });
    expect(first.choices[0]?.message.content).toBe("healthy");
    expect(state.calls.map((c) => c.model)).toEqual([
      "broken-lane",
      "healthy-lane",
    ]);

    // Second request: broken-lane is cooling, so it is tried last.
    state.calls = [];
    const second = await gatewayChatCompletion({ auth, request });
    expect(second.choices[0]?.message.content).toBe("healthy");
    expect(state.calls.map((c) => c.model)).toEqual(["healthy-lane"]);
  });

  it("fails an explicit model over only to the same upstream id", async () => {
    state.models = [
      model("groq", "openai/gpt-oss-120b"),
      model("omniroute", "openai/gpt-oss-120b"),
      model("omniroute", "meta/llama-3"),
    ];
    register(
      "groq",
      adapter("groq", {
        chat: async () => {
          throw new GatewayError("timeout", 504, "timeout", true);
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", { chat: async (m) => completion(m, m) }),
    );

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/groq/openai/gpt-oss-120b",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(state.calls.map((c) => c.model)).toEqual([
      "openai/gpt-oss-120b",
      "openai/gpt-oss-120b",
    ]);
    expect(result.mabdaa?.backend).toBe("omniroute");
  });

  it("stops starting attempts once the shared budget is exhausted", async () => {
    const previous = process.env.GATEWAY_TOTAL_TIMEOUT_MS;
    process.env.GATEWAY_TOTAL_TIMEOUT_MS = "200";
    resetEnvCache();
    try {
      state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
      register(
        "groq",
        adapter("groq", {
          chat: async () => {
            await new Promise((r) => setTimeout(r, 350));
            throw new GatewayError("Upstream provider timed out", 504, "timeout", true);
          },
        }),
      );
      register(
        "omniroute",
        adapter("omniroute", { chat: async (m) => completion(m, "too late") }),
      );

      const failure = await gatewayChatCompletion({
        auth,
        request: {
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
        },
      }).catch((err) => err);

      expect(failure).toMatchObject({ status: 504, category: "timeout" });
      expect(state.calls.map((c) => c.backend)).toEqual(["groq"]);
    } finally {
      if (previous === undefined) delete process.env.GATEWAY_TOTAL_TIMEOUT_MS;
      else process.env.GATEWAY_TOTAL_TIMEOUT_MS = previous;
      resetEnvCache();
    }
  });

  it("moves a cooling provider behind a healthy one", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];
    register("groq", adapter("groq", { chat: async (m) => completion(m) }));
    register("omniroute", adapter("omniroute", { chat: async (m) => completion(m) }));
    setCooldownForTests("groq", Date.now() + 30_000);

    const result = await gatewayChatCompletion({
      auth,
      request: {
        model: "mabdaa/auto",
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(result.mabdaa?.backend).toBe("omniroute");
    expect(state.calls.map((c) => c.backend)).toEqual(["omniroute"]);
  });
});

describe("gateway streaming failover", () => {
  beforeEach(() => {
    resetCircuits();
    resetModelHealth();
    state.models = [];
    state.adapters.clear();
    state.calls = [];
    process.env.GATEWAY_BACKEND_PRIORITY = "groq,omniroute";
    process.env.GATEWAY_MAX_ATTEMPTS = "3";
    resetEnvCache();
  });

  async function collect(gen: AsyncGenerator<StreamChunk, unknown, unknown>) {
    const chunks: StreamChunk[] = [];
    let meta: unknown;
    while (true) {
      const next = await gen.next();
      if (next.done) {
        meta = next.value;
        break;
      }
      chunks.push(next.value);
    }
    return { chunks, meta };
  }

  it("fails over before the first content chunk", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];

    register(
      "groq",
      adapter("groq", {
        stream: async function* () {
          // Role-only frame: nothing has been delivered to the customer yet.
          yield {
            id: "a",
            object: "chat.completion.chunk",
            created: 1,
            model: "auto:fast",
            choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }],
          };
          throw new GatewayError("reset", 502, "server_error", true);
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", {
        stream: async function* () {
          yield contentChunk("second answer");
        },
      }),
    );

    const { chunks, meta } = await collect(
      gatewayStreamChatCompletion({
        auth,
        request: {
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
          stream: true,
        },
      }),
    );

    expect(chunks.flatMap((c) => c.choices.map((x) => x.delta.content ?? ""))).toEqual([
      "second answer",
    ]);
    expect((meta as { backend: string }).backend).toBe("omniroute");
    expect((meta as { attempts: number }).attempts).toBe(2);
  });

  it("fails over a stream when the first backend rejects its credentials", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];

    register(
      "groq",
      adapter("groq", {
        stream: async function* () {
          throw new GatewayError("Invalid API key", 401, "auth", false, {
            upstreamAuth: true,
          });
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", {
        stream: async function* () {
          yield contentChunk("second answer");
        },
      }),
    );

    const { chunks, meta } = await collect(
      gatewayStreamChatCompletion({
        auth,
        request: {
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
          stream: true,
        },
      }),
    );

    expect(chunks.flatMap((c) => c.choices.map((x) => x.delta.content ?? ""))).toEqual([
      "second answer",
    ]);
    expect((meta as { backend: string }).backend).toBe("omniroute");
    expect((meta as { attempts: number }).attempts).toBe(2);
  });

  it("never restarts generation after content was delivered", async () => {
    state.models = [model("groq", "auto:fast"), model("omniroute", "free-router")];

    register(
      "groq",
      adapter("groq", {
        stream: async function* () {
          yield contentChunk("partial");
          throw new GatewayError("reset mid-stream", 502, "server_error", true);
        },
      }),
    );
    register(
      "omniroute",
      adapter("omniroute", {
        stream: async function* () {
          yield contentChunk("should not appear");
        },
      }),
    );

    const chunks: StreamChunk[] = [];
    let failure: unknown;
    try {
      for await (const chunk of gatewayStreamChatCompletion({
        auth,
        request: {
          model: "mabdaa/auto",
          messages: [{ role: "user", content: "hi" }],
          stream: true,
        },
      })) {
        chunks.push(chunk);
      }
    } catch (err) {
      failure = err;
    }

    expect(chunks[0]?.choices[0]?.delta.content).toBe("partial");
    expect(failure).toBeInstanceOf(GatewayError);
    expect(failure).toMatchObject({ streamStarted: true, status: 502 });
    expect(state.calls.map((c) => c.backend)).toEqual(["groq"]);
  });
});
