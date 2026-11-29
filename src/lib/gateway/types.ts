import type { ModelCapabilities } from "@/lib/db/schema";

export type BackendType =
  | "groq"
  | "omniroute"
  | "freellmapi"
  | "native"
  | "test";

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ContentPart[];
  name?: string;
  tool_call_id?: string;
  tool_calls?: unknown[];
};

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } };

export type ChatCompletionRequest = {
  model: string;
  messages: ChatMessage[];
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  stop?: string | string[];
  tools?: unknown[];
  tool_choice?: unknown;
  top_p?: number;
  presence_penalty?: number;
  frequency_penalty?: number;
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
    tool_calls?: unknown[];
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
      tool_calls?: unknown[];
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
  | "unknown";

export class GatewayError extends Error {
  constructor(
    message: string,
    public status: number,
    public category: AdapterErrorCategory,
    public retryable: boolean = false,
    public details?: unknown,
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
};

export type GatewayResultMeta = {
  requestId: string;
  backend: BackendType;
  provider?: string;
  requestedModel: string;
  actualModel: string;
  durationMs: number;
  usage?: UsageInfo;
};
