import { z } from "zod";
import {
  gatewayStreamChatCompletion,
  gatewayChatCompletion,
  toOpenAIError,
} from "@/lib/gateway";
import { requireSession, sessionToGatewayAuth } from "@/lib/auth/session";
import { tryAuthenticateDevToken } from "@/lib/auth/dev-token";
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
  const session = await requireSession();
  const devAuth = await tryAuthenticateDevToken(
    req.headers.get("authorization"),
  );
  if (!session && !devAuth) {
    return Response.json({ error: { message: "Unauthorized" } }, { status: 401 });
  }

  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return Response.json(
        { error: { message: parsed.error.message } },
        { status: 400 },
      );
    }

    const auth = devAuth
      ? { ...devAuth, source: "chat" as const }
      : sessionToGatewayAuth(session!, "chat");
    const {
      model,
      messages: msgs,
      stream,
      conversationId,
      temporary,
    } = parsed.data;

    // Persist user message when DB + conversation available (skip temporary)
    const db = temporary ? null : tryGetDb();
    let convId = temporary ? null : (conversationId ?? null);
    let convTitle: string | undefined;

    const sessionUser = session?.user ?? null;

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
          return Response.json(
            { error: { message: "Conversation not found" } },
            { status: 404 },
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

      return Response.json({ ...result, conversationId: convId });
    }

    const encoder = new TextEncoder();
    let fullContent = "";
    let metaBackend: string | undefined;
    let metaActual: string | undefined;
    let usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined;

    const readable = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        };

        try {
          if (convId) send("conversation", { id: convId, title: convTitle });

          const gen = gatewayStreamChatCompletion({
            auth,
            request: { model, messages: msgs, stream: true },
            conversationId: convId,
            signal: req.signal,
          });

          for await (const chunk of gen) {
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
              fullContent += delta;
              send("token", { content: delta });
            }
            if (chunk.model) metaActual = chunk.model;
            if (chunk.usage) usage = chunk.usage;
          }

          metaBackend = "streamed";

          if (db && convId && sessionUser) {
            await db.insert(messages).values({
              conversationId: convId,
              role: "assistant",
              content: fullContent,
              modelId: model,
              actualModelId: metaActual,
              backend: metaBackend,
              inputTokens: usage?.prompt_tokens,
              outputTokens: usage?.completion_tokens,
              totalTokens: usage?.total_tokens,
            });
            await db
              .update(conversations)
              .set({ updatedAt: new Date(), modelId: model })
              .where(eq(conversations.id, convId));
          }

          send("done", {
            conversationId: convId,
            content: fullContent,
            usage,
          });
          controller.close();
        } catch (err) {
          const { body } = toOpenAIError(err);
          send("error", body.error);
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const { status, body } = toOpenAIError(err);
    return Response.json(body, { status });
  }
}
