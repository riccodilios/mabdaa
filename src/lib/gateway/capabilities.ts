import type { ModelCapabilities } from "@/lib/db/schema";
import type { BackendType } from "./types";

export const BASE_CAPABILITIES: ModelCapabilities = {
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

const NON_CHAT_ID =
  /(^|[/_-])(embed|embedding|rerank|whisper|tts|speech|moderation|guard|safety|prompt-guard|translate|translation|image|diffusion|sdxl|flux|dall-e|stable-diffusion)([/_-]|$)/i;

const VISION_ID =
  /(vision|llava|pixtral|moondream|(^|[/_-])vl([/_-]|$)|qwen[-\d.]*vl|nemotron[-\d.]*vl|gemma[-\d.]*vision)/i;

/** Model families with well-established OpenAI-style function calling. */
const TOOL_FAMILY =
  /(llama-?3\.[123]|llama-?4|llama-4|llama3|(^|[/_-])qwen[23]|qwen[23]\.|qwen3|mistral|mixtral|ministral|gpt-oss|deepseek|kimi-k2|(^|[/_-])glm-?4|command-r|hermes-?3|dolphin|openchat|nous-)/i;

const REASONING_ID = /(reason|thinking|r1|qwq|o[134])/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function bool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    if (value === "true" || value === "1") return true;
    if (value === "false" || value === "0") return false;
  }
  return undefined;
}

function firstDefined(...values: Array<boolean | undefined>): boolean | undefined {
  return values.find((v) => v !== undefined);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === "string" ? v.toLowerCase() : ""))
    .filter(Boolean);
}

/**
 * Upstream capability flags in the wild use several shapes. Read all of them
 * instead of silently defaulting to false.
 */
function explicitCapabilities(raw: Record<string, unknown>) {
  const caps = asRecord(raw.capabilities) ?? {};
  const features = stringList(raw.features ?? raw.supported_features ?? raw.supportedFeatures);
  const params = stringList(raw.supported_parameters ?? raw.supportedParameters);
  const modalities = asRecord(raw.modalities) ?? {};

  const hasFeature = (...names: string[]) =>
    names.some((name) => features.includes(name));
  const hasParam = (...names: string[]) =>
    names.some((name) => params.includes(name));

  const tools = firstDefined(
    bool(caps.tool_calling),
    bool(caps.toolCalling),
    bool(caps.tools),
    bool(caps.function_calling),
    bool(caps.functionCalling),
    bool(raw.supports_tools),
    bool(raw.supportsTools),
    bool(raw.supports_function_calling),
    bool(raw.supportsFunctionCalling),
    bool(raw.tool_calling),
    hasFeature("tools", "tool_calling", "function_calling") ? true : undefined,
    hasParam("tools", "tool_choice", "parallel_tool_calls") ? true : undefined,
  );

  const streaming = firstDefined(
    bool(caps.streaming),
    bool(raw.supports_streaming),
    bool(raw.streaming),
    hasParam("stream") ? true : undefined,
  );

  const streamingToolCalls = firstDefined(
    bool(caps.streaming_tool_calls),
    bool(caps.streamingToolCalls),
    bool(raw.supports_streaming_tools),
    hasFeature("streaming_tools", "streaming_tool_calls") ? true : undefined,
  );

  const vision = firstDefined(
    bool(caps.vision),
    bool(raw.supports_vision),
    bool(raw.supportsVision),
    hasFeature("vision", "image_input") ? true : undefined,
    stringList(modalities.input).includes("image") ? true : undefined,
  );

  const embeddings = firstDefined(
    bool(caps.embeddings),
    bool(raw.embeddings),
    hasFeature("embeddings") ? true : undefined,
  );

  const imageGeneration = firstDefined(
    bool(caps.image_generation),
    bool(caps.imageGeneration),
    bool(raw.supports_image_generation),
    hasFeature("image_generation") ? true : undefined,
    stringList(modalities.output).includes("image") ? true : undefined,
  );

  const audioInput = firstDefined(
    bool(caps.audio_input),
    bool(raw.supports_audio_input),
    hasFeature("audio_input") ? true : undefined,
    stringList(modalities.input).includes("audio") ? true : undefined,
  );

  const audioOutput = firstDefined(
    bool(caps.audio_output),
    bool(raw.supports_audio_output),
    hasFeature("audio_output") ? true : undefined,
    stringList(modalities.output).includes("audio") ? true : undefined,
  );

  const webSearch = firstDefined(
    bool(caps.web_search),
    bool(raw.supports_web_search),
    hasFeature("web_search") ? true : undefined,
  );

  const fileInput = firstDefined(
    bool(caps.file_input),
    bool(raw.supports_file_input),
    hasFeature("file_input", "attachments") ? true : undefined,
  );

  return {
    tools,
    streaming,
    streamingToolCalls,
    vision,
    embeddings,
    imageGeneration,
    audioInput,
    audioOutput,
    webSearch,
    fileInput,
  };
}

export type CapabilityInferenceInput = {
  backend: BackendType;
  upstreamId: string;
  raw?: Record<string, unknown> | null;
  /** Provider adapter knowledge (explicit, per-model where possible). */
  hint?: Partial<ModelCapabilities>;
  /**
   * Only set when the backend is known to reliably forward OpenAI-style tools
   * for matching model families. Otherwise family names are not enough.
   */
  familyToolInference?: boolean;
};

/**
 * Resolve capabilities from (in order): explicit adapter hints, upstream
 * metadata, conservative model-family inference (only when the adapter opts
 * in), then safe defaults. Never invents a capability the upstream did not
 * declare or the adapter did not verify.
 */
export function inferCapabilities(
  input: CapabilityInferenceInput,
): ModelCapabilities {
  const raw = input.raw ?? {};
  const explicit = explicitCapabilities(raw);
  const id = input.upstreamId;
  const hint = input.hint ?? {};

  const nonChat = NON_CHAT_ID.test(id) || explicit.embeddings === true;
  const familyTools =
    !nonChat &&
    input.familyToolInference === true &&
    TOOL_FAMILY.test(id) &&
    !/(guard|safety|moderation)/i.test(id);
  const familyVision = !nonChat && VISION_ID.test(id);

  const text = nonChat ? false : true;
  const streaming = firstDefined(hint.streaming, explicit.streaming, true) ?? true;
  const toolCalling =
    !nonChat &&
    (firstDefined(hint.toolCalling, explicit.tools, familyTools ? true : undefined) ??
      false);
  const streamingToolCalls =
    toolCalling &&
    streaming &&
    (firstDefined(
      hint.streamingToolCalls,
      explicit.streamingToolCalls,
      true,
    ) ??
      true);
  const vision =
    firstDefined(hint.vision, explicit.vision, familyVision ? true : undefined) ??
    false;

  return {
    ...BASE_CAPABILITIES,
    text,
    streaming,
    vision,
    fileInput: firstDefined(hint.fileInput, explicit.fileInput) ?? false,
    toolCalling,
    streamingToolCalls,
    webSearch: firstDefined(hint.webSearch, explicit.webSearch) ?? false,
    imageGeneration:
      firstDefined(hint.imageGeneration, explicit.imageGeneration) ?? false,
    audioInput: firstDefined(hint.audioInput, explicit.audioInput) ?? false,
    audioOutput: firstDefined(hint.audioOutput, explicit.audioOutput) ?? false,
    embeddings: firstDefined(hint.embeddings, explicit.embeddings, nonChat && /embed/i.test(id) ? true : undefined) ?? false,
  };
}

export function hasCapability(
  capabilities: Partial<ModelCapabilities> | null | undefined,
  key: keyof ModelCapabilities,
): boolean {
  return Boolean(capabilities?.[key]);
}

export function isReasoningModel(id: string): boolean {
  return REASONING_ID.test(id);
}

/**
 * Normalize capabilities stored before newer fields existed.
 */
export function normalizeCapabilities(
  capabilities: Partial<ModelCapabilities> | null | undefined,
): ModelCapabilities {
  return { ...BASE_CAPABILITIES, ...(capabilities ?? {}) };
}
