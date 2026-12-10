import { randomUUID } from "crypto";
import {
  chatCompletionBodySchema,
  errorResponse,
  gatewayChatCompletion,
  gatewayStreamChatCompletion,
  normalizePublicError,
  type ChatCompletionRequest,
  type ChatMessage,
  type GatewayResultMeta,
  type StreamChunk,
} from "@/lib/gateway";
import { resolveGatewayAuth } from "@/lib/auth/request-auth";
import { consumeRateLimit, rateLimitHeaders, assertRateLimitAllowed } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toGatewayRequest(body: {
  model: string;
  messages: Array<{
    role: "system" | "user" | "assistant" | "tool";
    content?: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } }> | null;
    name?: string;
    tool_call_id?: string;
    tool_calls?: Array<{
      id: string;
      type: "function";
      function: { name: string; arguments: string | Record<string, unknown> };
    }>;
  }>;
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  stop?: string | string[];
  tools?: ChatCompletionRequest["tools"];
  tool_choice?: ChatCompletionRequest["tool_choice"];
  parallel_tool_calls?: boolean;
  top_p?: number;
  presence_penalty?: number;
  frequency_penalty?: number;
  seed?: number;
  response_format?: unknown;
  user?: string;
}): ChatCompletionRequest {
  const messages: ChatMessage[] = body.messages.map((message) => ({
    role: message.role,
    content: message.content ?? null,
    ...(message.name ? { name: message.name } : {}),
    ...(message.tool_call_id ? { tool_call_id: message.tool_call_id } : {}),
    ...(message.tool_calls
      ? {
          tool_calls: message.tool_calls.map((call) => ({
            id: call.id,
            type: "function" as const,
            function: {
              name: call.function.name,
              arguments:
                typeof call.function.arguments === "string"
                  ? call.function.arguments
                  : JSON.stringify(call.function.arguments ?? {}),
            },
          })),
        }
      : {}),
  }));

  return {
    model: body.model,
    messages,
    ...(body.stream ? { stream: true } : {}),
    ...(body.temperature !== undefined ? { temperature: body.temperature } : {}),
    ...(body.max_tokens !== undefined ? { max_tokens: body.max_tokens } : {}),
    ...(body.max_completion_tokens !== undefined
      ? { max_completion_tokens: body.max_completion_tokens }
      : {}),
    ...(body.stop !== undefined ? { stop: body.stop } : {}),
    ...(body.tools ? { tools: body.tools } : {}),
    ...(body.tool_choice !== undefined ? { tool_choice: body.tool_choice } : {}),
    ...(body.parallel_tool_calls !== undefined
      ? { parallel_tool_calls: body.parallel_tool_calls }
      : {}),
    ...(body.top_p !== undefined ? { top_p: body.top_p } : {}),
    ...(body.presence_penalty !== undefined
      ? { presence_penalty: body.presence_penalty }
      : {}),
    ...(body.frequency_penalty !== undefined
      ? { frequency_penalty: body.frequency_penalty }
      : {}),
    ...(body.seed !== undefined ? { seed: body.seed } : {}),
    ...(body.response_format !== undefined
      ? { response_format: body.response_format }
      : {}),
    ...(body.user !== undefined ? { user: body.user } : {}),
  };
}

function sseChunk(chunk: StreamChunk): string {
  return `data: ${JSON.stringify(chunk)}\n\n`;
}

export async function POST(req: Request) {
  const requestId = randomUUID();
  // Populated once rate limiting runs; attached to every later response,
  // including failures, so clients always see their current limit state.
  let limitHeaders: Record<string, string> = {};

  try {
    // Authenticate and meter before touching the body: unauthenticated callers
    // never get to spend parse work, and every post-auth failure (including
    // invalid JSON or a schema violation) carries rate-limit headers.
    const auth = await resolveGatewayAuth(req);
    const outcome = await consumeRateLimit(auth, req);
    limitHeaders = rateLimitHeaders(outcome);
    if (!outcome.allowed) {
      try {
        assertRateLimitAllowed(outcome);
      } catch (limitError) {
        return errorResponse(limitError, { requestId, headers: limitHeaders });
      }
    }

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return errorResponse(new SyntaxError("Invalid JSON"), {
        requestId,
        headers: limitHeaders,
      });
    }

    const parsed = chatCompletionBodySchema.safeParse(json);
    if (!parsed.success) {
      return errorResponse(parsed.error, { requestId, headers: limitHeaders });
    }

    const body = parsed.data;
    const request = toGatewayRequest(body);

    if (!body.stream) {
      const result = await gatewayChatCompletion({
        auth,
        request,
        signal: req.signal,
        requestId,
      });

      return Response.json(result, {
        headers: { ...limitHeaders, "X-Request-Id": requestId },
      });
    }

    const generator = gatewayStreamChatCompletion({
      auth,
      request: { ...request, stream: true },
      signal: req.signal,
      requestId,
    });

    // Buffer until the first content-bearing chunk. The gateway only yields
    // after a provider committed, so a failure here is a real HTTP error and
    // no SSE headers have been sent yet.
    let first: IteratorResult<StreamChunk, unknown>;
    try {
      first = await generator.next();
    } catch (err) {
      return errorResponse(err, { requestId, headers: limitHeaders });
    }

    if (first.done) {
      return errorResponse(
        new Error("The upstream stream ended without content."),
        { requestId, headers: limitHeaders },
      );
    }
    const firstChunk: StreamChunk = first.value;

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const push = (text: string) => {
          try {
            controller.enqueue(encoder.encode(text));
          } catch {
            // Client disconnected; aborting the generator below stops billing.
          }
        };

        push(sseChunk(firstChunk));

        try {
          while (true) {
            const next = await generator.next();
            if (next.done) break;
            push(sseChunk(next.value));
          }
          push("data: [DONE]\n\n");
        } catch (err) {
          // Content already reached the customer, so only a stream error is
          // legal here. Never restart generation on another provider.
          const normalized = normalizePublicError(err, requestId);
          push(
            `data: ${JSON.stringify({
              error: normalized.body.error,
            })}\n\n`,
          );
        } finally {
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
      async cancel() {
        await generator
          .return(undefined as unknown as GatewayResultMeta)
          .catch(() => undefined);
      },
    });

    return new Response(stream, {
      headers: {
        ...limitHeaders,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        "X-Request-Id": requestId,
      },
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers: limitHeaders });
  }
}
