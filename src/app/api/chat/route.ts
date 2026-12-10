import { randomUUID } from "crypto";
import { z } from "zod";
import {
  gatewayStreamChatCompletion,
  gatewayChatCompletion,
  errorResponse,
  normalizePublicError,
  type GatewayResultMeta,
  type StreamChunk,
} from "@/lib/gateway";
import { resolveGatewayAuth } from "@/lib/auth/request-auth";
import { requireSession } from "@/lib/auth/session";
import {
  assertRateLimitAllowed,
  consumeRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { tryGetDb } from "@/lib/db";
import { conversations, messages } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  model: z.string().min(1),
  messages: z
    .array(
      z.object({
        role: z.enum(["system", "user", "assistant", "tool"]),
        content: z.string(),
      }),
    )
    .min(1),
  stream: z.boolean().optional().default(true),
  /** Skip DB persistence (incognito / temporary chat). */
  temporary: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const requestId = randomUUID();
  let limitHeaders: Record<string, string> = {};

  try {
    // Same order as /v1/chat/completions: auth and metering precede body
    // parsing so validation failures still expose rate-limit state.
    const auth = await resolveGatewayAuth(req, "chat");
    const outcome = await consumeRateLimit(auth, req);
    limitHeaders = { ...rateLimitHeaders(outcome), "X-Request-Id": requestId };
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

    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return errorResponse(parsed.error, { requestId, headers: limitHeaders });
    }

    const {
      model,
      messages: msgs,
      stream,
      conversationId,
      temporary,
    } = parsed.data;

    const session = temporary ? null : await requireSession();
    const sessionUser = session?.user ?? null;

    // Persist user message when DB + conversation available (skip temporary)
    const db = temporary ? null : tryGetDb();
    let convId = temporary ? null : (conversationId ?? null);
    let convTitle: string | undefined;

    if (db && sessionUser) {
      if (!convId) {
        const title =
          msgs.find((m) => m.role === "user")?.content.slice(0, 80) ??
          "New conversation";
        convTitle = title;
        const [conv] = await db
          .insert(conversations)
          .values({
            userId: sessionUser.id,
            title,
            modelId: model,
          })
          .returning();
        convId = conv.id;
      } else {
        const owned = await db
          .select()
          .from(conversations)
          .where(
            and(
              eq(conversations.id, convId),
              eq(conversations.userId, sessionUser.id),
            ),
          )
          .limit(1);
        if (!owned[0]) {
          return errorResponse(
            new Error("Conversation not found"),
            { requestId, headers: limitHeaders },
          );
        }
      }

      const lastUser = [...msgs].reverse().find((m) => m.role === "user");
      if (lastUser) {
        await db.insert(messages).values({
          conversationId: convId!,
          role: "user",
          content: lastUser.content,
          modelId: model,
        });
      }
    }

    if (!stream) {
      const result = await gatewayChatCompletion({
        auth,
        request: { model, messages: msgs, stream: false },
        conversationId: convId,
        signal: req.signal,
        requestId,
      });

      if (db && convId && sessionUser) {
        await db.insert(messages).values({
          conversationId: convId,
          role: "assistant",
          content: result.choices[0]?.message.content ?? "",
          modelId: model,
          actualModelId: result.mabdaa?.actual_model,
          backend: result.mabdaa?.backend,
          inputTokens: result.usage?.prompt_tokens,
          outputTokens: result.usage?.completion_tokens,
          totalTokens: result.usage?.total_tokens,
        });
        await db
          .update(conversations)
          .set({ updatedAt: new Date(), modelId: model })
          .where(eq(conversations.id, convId));
      }

      return Response.json(
        { ...result, conversationId: convId },
        { headers: limitHeaders },
      );
    }

    const generator = gatewayStreamChatCompletion({
      auth,
      request: { model, messages: msgs, stream: true },
      conversationId: convId,
      signal: req.signal,
      requestId,
    });

    // Wait for the first committed chunk so a provider outage becomes a real
    // HTTP error before any SSE headers are flushed.
    let first: IteratorResult<StreamChunk, GatewayResultMeta>;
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
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          try {
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          } catch {
            // Client disconnected.
          }
        };

        let fullContent = "";
        let meta: GatewayResultMeta | undefined;

        try {
          if (convId) send("conversation", { id: convId, title: convTitle });

          const handleChunk = (chunk: StreamChunk) => {
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
              fullContent += delta;
              send("token", { content: delta });
            }
          };

          handleChunk(firstChunk);

          while (true) {
            const next = await generator.next();
            if (next.done) {
              meta = next.value;
              break;
            }
            handleChunk(next.value);
          }

          if (db && convId && sessionUser) {
            await db.insert(messages).values({
              conversationId: convId,
              role: "assistant",
              content: fullContent,
              modelId: model,
              actualModelId: meta?.actualModel,
              backend: meta?.backend,
              inputTokens: meta?.usage?.prompt_tokens,
              outputTokens: meta?.usage?.completion_tokens,
              totalTokens: meta?.usage?.total_tokens,
            });
            await db
              .update(conversations)
              .set({ updatedAt: new Date(), modelId: model })
              .where(eq(conversations.id, convId));
          }

          send("done", {
            conversationId: convId,
            content: fullContent,
            usage: meta?.usage,
            model: meta?.actualModel,
            backend: meta?.backend,
          });
        } catch (err) {
          // After content has been streamed we can only report the failure.
          const normalized = normalizePublicError(err, requestId);
          send("error", normalized.body.error);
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

    return new Response(readable, {
      headers: {
        ...limitHeaders,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers: limitHeaders });
  }
}
