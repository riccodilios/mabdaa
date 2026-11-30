import type {
  AdapterHealth,
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  InferenceAdapter,
  StreamChunk,
  BackendType,
} from "../types";
import { GatewayError } from "../types";

type CompatibleAdapterOptions = {
  type: BackendType;
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultTimeoutMs?: number;
  /** Optional query string for model discovery (e.g. FreeLLMAPI ready-only). */
  modelsQuery?: string;
  /** Extra headers returned by some backends (e.g. FreeLLMAPI X-Routed-Via). */
  extractProvider?: (headers: Headers) => string | undefined;
  extractActualModel?: (
    body: Record<string, unknown>,
    headers: Headers,
    requested: string,
  ) => string;
};

/**
 * Shared OpenAI-compatible HTTP client used by OmniRoute and FreeLLMAPI adapters.
 * Both expose POST /chat/completions and GET /models under a /v1 base.
 */
export class OpenAICompatibleAdapter implements InferenceAdapter {
  readonly type: BackendType;
  readonly name: string;
  private baseUrl: string;
  private apiKey: string;
  private defaultTimeoutMs: number;
  private modelsQuery?: string;
  private extractProvider?: (headers: Headers) => string | undefined;
  private extractActualModel: (
    body: Record<string, unknown>,
    headers: Headers,
    requested: string,
  ) => string;

  constructor(opts: CompatibleAdapterOptions) {
    this.type = opts.type;
    this.name = opts.name;
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.apiKey = opts.apiKey;
    this.defaultTimeoutMs = opts.defaultTimeoutMs ?? 120_000;
    this.modelsQuery = opts.modelsQuery;
    this.extractProvider = opts.extractProvider;
    this.extractActualModel =
      opts.extractActualModel ??
      ((body, _h, requested) =>
        typeof body.model === "string" ? body.model : requested);
  }

  private headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }

  async healthCheck(): Promise<AdapterHealth> {
    const started = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        method: "GET",
        headers: this.headers(),
        signal: AbortSignal.timeout(8_000),
      });
      const latencyMs = Date.now() - started;
      if (!res.ok) {
        return {
          healthy: false,
          latencyMs,
          message: `HTTP ${res.status}`,
          checkedAt: new Date(),
        };
      }
      return { healthy: true, latencyMs, checkedAt: new Date() };
    } catch (e) {
      const raw = e instanceof Error ? e.message : "health check failed";
      const local =
        /localhost|127\.0\.0\.1/i.test(this.baseUrl) &&
        /fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(raw);
      return {
        healthy: false,
        latencyMs: Date.now() - started,
        message: local
          ? `${raw} — ${this.name} base URL is local (${this.baseUrl}); Netlify cannot reach it. Set a public HTTPS URL.`
          : raw,
        checkedAt: new Date(),
      };
    }
  }

  async listModels(): Promise<DiscoveredModel[]> {
    const modelsPath = this.modelsQuery
      ? `${this.baseUrl}/models?${this.modelsQuery.replace(/^\?/, "")}`
      : `${this.baseUrl}/models`;
    const res = await this.fetchJson(modelsPath, {
      method: "GET",
    });
    const data = (res as { data?: unknown[] }).data;
    if (!Array.isArray(data)) return [];

    return data
      .map((raw) => {
        const item = raw as Record<string, unknown>;
        const id = String(item.id ?? "");
        const ownedBy = String(item.owned_by ?? item.provider ?? "unknown");
        const context =
          typeof item.context_length === "number"
            ? item.context_length
            : typeof item.context_window === "number"
              ? item.context_window
              : undefined;

        const caps = (item.capabilities ?? {}) as Record<string, unknown>;
        const executionStatus = item.execution_status as string | undefined;
        // Never advertise exhausted / needsKey / rate-limited slots in Mabdaa UI.
        const blockedStatus =
          executionStatus === "exhausted" ||
          executionStatus === "needsKey" ||
          executionStatus === "rate_limited" ||
          executionStatus === "error";
        const available =
          !blockedStatus &&
          (executionStatus === undefined ||
            executionStatus === "ready" ||
            item.available === true) &&
          item.available !== false;

        return {
          upstreamId: id,
          displayName: String(item.name ?? id),
          provider: ownedBy,
          capabilities: {
            text: true,
            streaming: true,
            vision: Boolean(caps.vision ?? item.supports_vision),
            toolCalling: Boolean(
              caps.tool_calling ?? caps.tools ?? item.supports_tools,
            ),
            fileInput: Boolean(caps.attachment ?? caps.file_input),
            webSearch: Boolean(caps.web_search),
            imageGeneration: false,
            audioInput: false,
            audioOutput: false,
            embeddings: id.includes("embed"),
          },
          contextLimit: context,
          available,
          metadata: {
            execution_status: executionStatus,
            raw_owned_by: ownedBy,
          },
        };
      })
      .filter((m) => m.available && Boolean(m.upstreamId));
  }

  async chatCompletion(
    request: ChatCompletionRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<ChatCompletionResponse> {
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    options?.signal?.addEventListener("abort", onAbort);

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ ...request, stream: false }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw await this.toGatewayError(res);
      }

      const body = (await res.json()) as Record<string, unknown>;
      const actualModel = this.extractActualModel(
        body,
        res.headers,
        request.model,
      );
      const provider = this.extractProvider?.(res.headers);

      return {
        ...(body as unknown as ChatCompletionResponse),
        model: actualModel,
        mabdaa: {
          request_id: String(body.id ?? ""),
          backend: this.type,
          provider,
          actual_model: actualModel,
          requested_model: request.model,
        },
      };
    } catch (e) {
      if (e instanceof GatewayError) throw e;
      if (e instanceof Error && e.name === "AbortError") {
        throw new GatewayError("Request timed out", 504, "timeout", true);
      }
      throw this.toUpstreamConnectError(e);
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onAbort);
    }
  }

  async *streamChatCompletion(
    request: ChatCompletionRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    options?.signal?.addEventListener("abort", onAbort);

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          ...this.headers(),
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ ...request, stream: true }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw await this.toGatewayError(res);
      }
      if (!res.body) {
        throw new GatewayError("No stream body", 502, "server_error", true);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(":")) continue;
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") return;
          try {
            const chunk = JSON.parse(data) as StreamChunk;
            yield chunk;
          } catch {
            // skip malformed SSE lines
          }
        }
      }
    } catch (e) {
      if (e instanceof GatewayError) throw e;
      if (e instanceof Error && e.name === "AbortError") {
        throw new GatewayError("Stream timed out", 504, "timeout", true);
      }
      throw this.toUpstreamConnectError(e);
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onAbort);
    }
  }

  private toUpstreamConnectError(e: unknown): GatewayError {
    const raw = e instanceof Error ? e.message : "Upstream request failed";
    const local = /localhost|127\.0\.0\.1/i.test(this.baseUrl);
    const message =
      local && /fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(raw)
        ? `${this.name} is unreachable from this host (${this.baseUrl}). On Netlify, set OMNIROUTE_BASE_URL / FREELLMAPI_BASE_URL to a public HTTPS URL — localhost cannot work.`
        : raw;
    return new GatewayError(message, 502, "unavailable", true);
  }

  private async fetchJson(
    url: string,
    init: RequestInit,
  ): Promise<unknown> {
    const res = await fetch(url, {
      ...init,
      headers: { ...this.headers(), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw await this.toGatewayError(res);
    return res.json();
  }

  private async toGatewayError(res: Response): Promise<GatewayError> {
    let message = `Upstream error ${res.status}`;
    let details: unknown;
    try {
      const body = await res.json();
      details = body;
      const err = (body as { error?: { message?: string } }).error;
      if (err?.message) message = err.message;
    } catch {
      try {
        message = await res.text();
      } catch {
        /* ignore */
      }
    }

    const status = res.status;
    if (status === 401 || status === 403) {
      return new GatewayError(message, status, "auth", false, details);
    }
    if (status === 400 || status === 422) {
      return new GatewayError(message, status, "invalid_request", false, details);
    }
    if (status === 404) {
      return new GatewayError(message, status, "not_found", false, details);
    }
    if (status === 429) {
      return new GatewayError(message, status, "rate_limit", true, details);
    }
    if (status >= 500) {
      return new GatewayError(message, status, "server_error", true, details);
    }
    return new GatewayError(message, status, "unknown", false, details);
  }
}
