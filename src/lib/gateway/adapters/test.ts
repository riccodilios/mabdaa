import type {
  AdapterHealth,
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  InferenceAdapter,
  StreamChunk,
} from "../types";

/**
 * Controlled test adapter for CI and local UI without real inference credentials.
 * NEVER used in production unless GATEWAY_ENABLE_TEST_ADAPTER=true.
 * Clearly labeled — does not pretend to be a real model provider.
 */
export class TestAdapter implements InferenceAdapter {
  readonly type = "test" as const;
  readonly name = "Test Adapter";

  async healthCheck(): Promise<AdapterHealth> {
    return { healthy: true, latencyMs: 1, checkedAt: new Date() };
  }

  async listModels(): Promise<DiscoveredModel[]> {
    return [
      {
        upstreamId: "mabdaa-test/echo",
        displayName: "Mabdaa Test Echo",
        provider: "mabdaa-test",
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          toolCalling: false,
        },
        contextLimit: 8192,
        available: true,
        metadata: { test: true },
      },
    ];
  }

  async chatCompletion(
    request: ChatCompletionRequest,
  ): Promise<ChatCompletionResponse> {
    const lastUser = [...request.messages]
      .reverse()
      .find((m) => m.role === "user");
    const text =
      typeof lastUser?.content === "string"
        ? lastUser.content
        : JSON.stringify(lastUser?.content ?? "");

    const content = `[Mabdaa Test Adapter] Echo: ${text.slice(0, 2000)}`;
    const promptTokens = Math.ceil(text.length / 4);
    const completionTokens = Math.ceil(content.length / 4);

    return {
      id: `test-${Date.now()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: "mabdaa-test/echo",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content },
          finish_reason: "stop",
        },
      ],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
        estimated: true,
      },
      mabdaa: {
        request_id: `test-${Date.now()}`,
        backend: "test",
        provider: "mabdaa-test",
        actual_model: "mabdaa-test/echo",
        requested_model: request.model,
      },
    };
  }

  async *streamChatCompletion(
    request: ChatCompletionRequest,
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const result = await this.chatCompletion(request);
    const content = result.choices[0]?.message.content ?? "";
    const id = result.id;
    const created = result.created;

    yield {
      id,
      object: "chat.completion.chunk",
      created,
      model: result.model,
      choices: [
        {
          index: 0,
          delta: { role: "assistant", content: "" },
          finish_reason: null,
        },
      ],
    };

    const words = content.split(/(\s+)/);
    for (const word of words) {
      yield {
        id,
        object: "chat.completion.chunk",
        created,
        model: result.model,
        choices: [
          {
            index: 0,
            delta: { content: word },
            finish_reason: null,
          },
        ],
      };
    }

    yield {
      id,
      object: "chat.completion.chunk",
      created,
      model: result.model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: result.usage,
    };
  }
}

export function createTestAdapter(): InferenceAdapter {
  return new TestAdapter();
}
