import type { ModelCapabilities } from "@/lib/db/schema";

export type BackendType =
  | "groq"
  | "omniroute"
  | "freellmapi"
  | "native"
  | "test";

export type ToolFunctionDefinition = {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  strict?: boolean;
};

export type ToolDefinition = {
  type: "function";
  function: ToolFunctionDefinition;
};

export type ToolChoice =
  | "auto"
  | "none"
  | "required"
  | { type: "function"; function: { name: string } };

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ContentPart[] | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
};

export type ChatCompletionRequest = {
  model: string;
  messages: ChatMessage[];
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  stop?: string | string[];
  tools?: ToolDefinition[];
  tool_choice?: ToolChoice;
  parallel_tool_calls?: boolean;
  top_p?: number;
  presence_penalty?: number;
  frequency_penalty?: number;
  seed?: number;
  response_format?: unknown;
  user?: string;
};

export type UsageInfo = {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated?: boolean;
};

export type ChatCompletionChoice = {
  index: number;
  message: {
    role: "assistant";
    content: string | null;
    tool_calls?: ToolCall[];
    refusal?: string | null;
  };
  finish_reason: string | null;
};

export type ChatCompletionResponse = {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: ChatCompletionChoice[];
  usage?: UsageInfo;
  mabdaa?: {
    request_id: string;
    backend: BackendType;
    provider?: string;
    actual_model: string;
    requested_model: string;
    fallback_backend?: BackendType;
    attempts?: number;
  };
};

export type StreamToolCallDelta = {
  index: number;
  id?: string;
  type?: "function";
  function?: {
    name?: string;
    arguments?: string;
  };
};

export type StreamChunk = {
  id: string;
  object: "chat.completion.chunk";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: "assistant";
      content?: string | null;
      tool_calls?: StreamToolCallDelta[];
      refusal?: string | null;
    };
    finish_reason: string | null;
  }>;
  usage?: UsageInfo;
};

export type DiscoveredModel = {
  upstreamId: string;
  displayName: string;
  provider: string;
  capabilities: Partial<ModelCapabilities>;
  contextLimit?: number;
  available: boolean;
  metadata?: Record<string, unknown>;
};

export type AdapterHealth = {
  healthy: boolean;
  latencyMs?: number;
  message?: string;
  checkedAt: Date;
};

export type AdapterErrorCategory =
  | "auth"
  | "invalid_request"
  | "not_found"
  | "rate_limit"
  | "quota"
  | "timeout"
  | "unavailable"
  | "server_error"
  | "cancelled"
  | "unknown";

export class GatewayError extends Error {
  constructor(
    message: string,
    public status: number,
    public category: AdapterErrorCategory,
    public retryable: boolean = false,
    public details?: unknown,
    /** Set when a stream already delivered content before failing. */
    public streamStarted: boolean = false,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

export interface InferenceAdapter {
  readonly type: BackendType;
  readonly name: string;
  healthCheck(): Promise<AdapterHealth>;
  listModels(): Promise<DiscoveredModel[]>;
  chatCompletion(
    request: ChatCompletionRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<ChatCompletionResponse>;
  streamChatCompletion(
    request: ChatCompletionRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): AsyncGenerator<StreamChunk, void, unknown>;
}

export type GatewayAuthContext = {
  userId: string;
  clerkId?: string;
  apiKeyId?: string | null;
  role: "user" | "admin" | "super_admin";
  plan: string;
  source: "chat" | "api";
  allowedModels?: string[] | null;
  /** Per-key override from api_keys.rate_limit_rpm. */
  rateLimitRpm?: number | null;
};

export type GatewayResultMeta = {
  requestId: string;
  backend: BackendType;
  provider?: string;
  requestedModel: string;
  actualModel: string;
  durationMs: number;
  usage?: UsageInfo;
  attempts?: number;
};
