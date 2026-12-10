import { randomUUID } from "crypto";
import { z } from "zod";
import type {
  ChatCompletionRequest,
  ChatMessage,
  StreamChunk,
  ToolCall,
} from "./types";
import { GatewayError } from "./types";
import type { CanonicalModel } from "./models";

const MAX_TOOLS = 128;
const MAX_TOOL_CALLS = 32;

export const contentPartSchema = z.union([
  z.object({
    type: z.literal("text"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("image_url"),
    image_url: z.object({
      url: z.string().min(1).max(2_000_000),
      detail: z.enum(["auto", "low", "high"]).optional(),
    }),
  }),
]);

export const toolCallSchema = z.object({
  id: z.string().min(1).max(256),
  type: z.literal("function"),
  function: z.object({
    name: z.string().min(1).max(128),
    arguments: z.union([z.string(), z.record(z.string(), z.unknown())]),
  }),
});

export const toolSchema = z.object({
  type: z.literal("function"),
  function: z.object({
    name: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9_-]+$/, "Function names may contain a-z, A-Z, 0-9, _ and -"),
    description: z.string().max(4096).optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
    strict: z.boolean().optional(),
  }),
});

export const toolChoiceSchema = z.union([
  z.enum(["auto", "none", "required"]),
  z.object({
    type: z.literal("function"),
    function: z.object({ name: z.string().min(1).max(64) }),
  }),
]);

export const messageSchema = z
  .object({
    role: z.enum(["system", "user", "assistant", "tool"]),
    content: z
      .union([z.string(), z.array(contentPartSchema), z.null()])
      .optional(),
    name: z.string().max(128).optional(),
    tool_call_id: z.string().max(256).optional(),
    tool_calls: z.array(toolCallSchema).max(MAX_TOOL_CALLS).optional(),
  })
  .superRefine((message, ctx) => {
    if (message.role === "tool") {
      if (!message.tool_call_id) {
        ctx.addIssue({
          code: "custom",
          path: ["tool_call_id"],
          message: "tool messages require tool_call_id",
        });
      }
      if (typeof message.content !== "string") {
        ctx.addIssue({
          code: "custom",
          path: ["content"],
          message: "tool messages require string content",
        });
      }
      return;
    }

    if (message.role === "assistant") {
      if (
        (message.content === undefined || message.content === null) &&
        !message.tool_calls?.length
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["content"],
          message: "assistant messages require content or tool_calls",
        });
      }
      return;
    }

    if (message.content === undefined || message.content === null) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: `${message.role} messages require content`,
      });
    }
  });

export const chatCompletionBodySchema = z.object({
  model: z.string().min(1).max(256),
  messages: z.array(messageSchema).min(1).max(500),
  stream: z.boolean().optional().default(false),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().positive().max(128_000).optional(),
  max_completion_tokens: z.number().int().positive().max(128_000).optional(),
  stop: z.union([z.string(), z.array(z.string())]).optional(),
  tools: z.array(toolSchema).max(MAX_TOOLS).optional(),
  tool_choice: toolChoiceSchema.optional(),
  parallel_tool_calls: z.boolean().optional(),
  top_p: z.number().min(0).max(1).optional(),
  presence_penalty: z.number().min(-2).max(2).optional(),
  frequency_penalty: z.number().min(-2).max(2).optional(),
  seed: z.number().int().optional(),
  response_format: z.record(z.string(), z.unknown()).optional(),
  user: z.string().max(256).optional(),
});

export function requestHasTools(request: ChatCompletionRequest): boolean {
  return Boolean(request.tools && request.tools.length > 0);
}

export function requestHasImages(request: ChatCompletionRequest): boolean {
  return request.messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((part) => part.type === "image_url"),
  );
}

export function validateToolRequestShape(request: ChatCompletionRequest): void {
  if (request.tool_choice !== undefined && !requestHasTools(request)) {
    throw new GatewayError(
      "tool_choice requires at least one tool definition.",
      400,
      "invalid_request",
      false,
      { param: "tool_choice", code: "invalid_request" },
    );
  }
  if (request.tools) {
    const names = new Set<string>();
    for (const tool of request.tools) {
      if (names.has(tool.function.name)) {
        throw new GatewayError(
          `Duplicate tool name: ${tool.function.name}`,
          400,
          "invalid_request",
          false,
          { param: "tools", code: "invalid_request" },
        );
      }
      names.add(tool.function.name);
    }
  }
}

/**
 * Reject tool/vision requests on models that do not declare the capability.
 * Auto requests are handled by filtering candidates instead.
 */
export function validateCapabilitiesForModel(
  model: CanonicalModel,
  request: ChatCompletionRequest,
): void {
  if (requestHasTools(request)) {
    if (!model.capabilities.toolCalling) {
      throw new GatewayError(
        "The selected model does not support tool calling.",
        400,
        "invalid_request",
        false,
        { param: "tools", code: "unsupported_feature", model: model.canonicalId },
      );
    }
    if (request.stream && !model.capabilities.streamingToolCalls) {
      throw new GatewayError(
        "The selected model does not support streaming tool calls. Retry with stream=false.",
        400,
        "invalid_request",
        false,
        { param: "stream", code: "unsupported_feature", model: model.canonicalId },
      );
    }
  }

  if (requestHasImages(request) && !model.capabilities.vision) {
    throw new GatewayError(
      "The selected model does not support image input.",
      400,
      "invalid_request",
      false,
      { param: "messages", code: "unsupported_feature", model: model.canonicalId },
    );
  }
}

function stringifyArguments(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "{}";
  try {
    return JSON.stringify(value);
  } catch {
    return "{}";
  }
}

/**
 * Normalize provider tool calls into the OpenAI Chat Completions shape.
 * Preserves IDs and multiple calls; serializes object arguments.
 */
export function normalizeToolCalls(value: unknown): ToolCall[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const calls: ToolCall[] = [];
  for (const raw of value.slice(0, MAX_TOOL_CALLS)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const fn = (item.function ?? {}) as Record<string, unknown>;
    const name = typeof fn.name === "string" ? fn.name : "";
    if (!name) continue;
    calls.push({
      id:
        typeof item.id === "string" && item.id.length > 0
          ? item.id
          : `call_${randomUUID()}`,
      type: "function",
      function: {
        name,
        arguments: stringifyArguments(fn.arguments),
      },
    });
  }
  return calls.length > 0 ? calls : undefined;
}

export function normalizeStreamToolCalls(
  value: unknown,
): Array<{
  index: number;
  id?: string;
  type?: "function";
  function?: { name?: string; arguments?: string };
}> | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const calls = value
    .map((raw, fallbackIndex) => {
      if (!raw || typeof raw !== "object") return null;
      const item = raw as Record<string, unknown>;
      const fn = (item.function ?? {}) as Record<string, unknown>;
      const name = typeof fn.name === "string" ? fn.name : undefined;
      const args =
        typeof fn.arguments === "string"
          ? fn.arguments
          : fn.arguments === undefined
            ? undefined
            : stringifyArguments(fn.arguments);
      if (!name && args === undefined && typeof item.id !== "string") return null;
      return {
        index:
          typeof item.index === "number" && Number.isFinite(item.index)
            ? item.index
            : fallbackIndex,
        ...(typeof item.id === "string" ? { id: item.id } : {}),
        type: "function" as const,
        function: {
          ...(name ? { name } : {}),
          ...(args !== undefined ? { arguments: args } : {}),
        },
      };
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  return calls.length > 0 ? calls : undefined;
}

export function normalizeFinishReason(
  finishReason: unknown,
  hasToolCalls: boolean,
): string | null {
  if (typeof finishReason === "string" && finishReason.length > 0) {
    return finishReason === "function_call" ? "tool_calls" : finishReason;
  }
  return hasToolCalls ? "tool_calls" : null;
}

/**
 * Normalize one provider choice message. Used by every adapter so customers
 * always see IDs, string arguments and a consistent finish_reason.
 */
export function normalizeAssistantMessage(
  message: unknown,
  _finishReason?: unknown,
): {
  role: "assistant";
  content: string | null;
  tool_calls?: ToolCall[];
  refusal?: string | null;
} {
  const raw = (message && typeof message === "object" ? message : {}) as Record<
    string,
    unknown
  >;
  const toolCalls = normalizeToolCalls(raw.tool_calls);
  const content =
    typeof raw.content === "string"
      ? raw.content
      : Array.isArray(raw.content)
        ? raw.content
            .map((part) =>
              part && typeof part === "object" && "text" in part
                ? String((part as { text?: unknown }).text ?? "")
                : "",
            )
            .join("")
        : null;

  return {
    role: "assistant",
    content,
    ...(toolCalls ? { tool_calls: toolCalls } : {}),
    ...(typeof raw.refusal === "string" ? { refusal: raw.refusal } : {}),
  };
}

export function normalizeStreamChunk(raw: unknown): StreamChunk | null {
  if (!raw || typeof raw !== "object") return null;
  const chunk = raw as Record<string, unknown>;
  const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
  if (choices.length === 0 && !chunk.usage) return null;

  return {
    id: typeof chunk.id === "string" ? chunk.id : `chatcmpl_${randomUUID()}`,
    object: "chat.completion.chunk",
    created:
      typeof chunk.created === "number"
        ? chunk.created
        : Math.floor(Date.now() / 1000),
    model: typeof chunk.model === "string" ? chunk.model : "",
    choices: choices.map((rawChoice, index) => {
      const choice = (rawChoice ?? {}) as Record<string, unknown>;
      const delta = (choice.delta ?? {}) as Record<string, unknown>;
      const toolCalls = normalizeStreamToolCalls(delta.tool_calls);
      return {
        index: typeof choice.index === "number" ? choice.index : index,
        delta: {
          ...(delta.role === "assistant" ? { role: "assistant" as const } : {}),
          ...(typeof delta.content === "string" || delta.content === null
            ? { content: delta.content as string | null }
            : {}),
          ...(toolCalls ? { tool_calls: toolCalls } : {}),
          ...(typeof delta.refusal === "string" ? { refusal: delta.refusal } : {}),
        },
        finish_reason: normalizeFinishReason(
          choice.finish_reason,
          Boolean(toolCalls),
        ),
      };
    }),
    ...(chunk.usage && typeof chunk.usage === "object"
      ? { usage: chunk.usage as StreamChunk["usage"] }
      : {}),
  };
}

export type { ChatMessage };
