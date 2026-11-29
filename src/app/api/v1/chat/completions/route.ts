import { z } from "zod";
import {
  gatewayChatCompletion,
  gatewayStreamChatCompletion,
  toOpenAIError,
  GatewayError,
} from "@/lib/gateway";
import { authenticateApiKey } from "@/lib/auth/api-key-auth";
import { tryAuthenticateDevToken } from "@/lib/auth/dev-token";
import { requireSession, sessionToGatewayAuth } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.union([z.string(), z.array(z.unknown())]),
  name: z.string().optional(),
  tool_call_id: z.string().optional(),
  tool_calls: z.array(z.unknown()).optional(),
});

const bodySchema = z.object({
  model: z.string().min(1).max(256),
  messages: z.array(messageSchema).min(1).max(500),
  stream: z.boolean().optional().default(false),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().positive().max(128_000).optional(),
  stop: z.union([z.string(), z.array(z.string())]).optional(),
  tools: z.array(z.unknown()).optional(),
  tool_choice: z.unknown().optional(),
  top_p: z.number().min(0).max(1).optional(),
  presence_penalty: z.number().optional(),
  frequency_penalty: z.number().optional(),
  user: z.string().optional(),
});

async function resolveAuth(req: Request) {
  const authHeader = req.headers.get("authorization");
  const dev = await tryAuthenticateDevToken(authHeader);
  if (dev) return dev;

  if (authHeader?.startsWith("Bearer mabdaa_")) {
    return authenticateApiKey(authHeader);
  }

  // Allow session-authenticated browser clients hitting /v1 as well
  const session = await requireSession();
  if (session?.user || session?.clerkId) {
    return sessionToGatewayAuth(session, "api");
  }

  if (authHeader) {
    return authenticateApiKey(authHeader);
  }

  throw new GatewayError("Unauthorized", 401, "auth", false);
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return Response.json(
        {
          error: {
            message: parsed.error.message,
            type: "invalid_request",
            code: "invalid_request",
          },
        },
        { status: 400 },
      );
    }

    const auth = await resolveAuth(req);
    const body = parsed.data;

    if (body.stream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            const gen = gatewayStreamChatCompletion({
              auth,
              request: {
                ...body,
                messages: body.messages.map((m) => ({
                  ...m,
                  content: m.content as string,
                })),
                stream: true,
              },
              signal: req.signal,
            });

            for await (const chunk of gen) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`),
              );
            }
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          } catch (err) {
            const { status, body: errBody } = toOpenAIError(err);
            // If headers not sent conceptually — emit error event then close
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ error: errBody.error, status })}\n\n`,
              ),
            );
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

    const result = await gatewayChatCompletion({
      auth,
      request: {
        ...body,
        messages: body.messages.map((m) => ({
          ...m,
          content: m.content as string,
        })),
        stream: false,
      },
      signal: req.signal,
    });

    return Response.json(result);
  } catch (err) {
    const { status, body } = toOpenAIError(err);
    return Response.json(body, { status });
  }
}
