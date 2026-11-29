import { z } from "zod";
import { and, asc, eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { conversations, messages } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function ownedConversation(userId: string, id: string) {
  const db = tryGetDb();
  if (!db) return null;
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function GET(_req: Request, { params }: Params) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const conv = await ownedConversation(session.user.id, id);
  if (!conv) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const db = tryGetDb()!;
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));

  return Response.json({ conversation: conv, messages: msgs });
}

const patchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  archived: z.boolean().optional(),
  projectId: z.string().uuid().nullable().optional(),
  modelId: z.string().optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const conv = await ownedConversation(session.user.id, id);
  if (!conv) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = patchSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }

  const db = tryGetDb()!;
  const [updated] = await db
    .update(conversations)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(conversations.id, id))
    .returning();

  return Response.json({ conversation: updated });
}

export async function DELETE(_req: Request, { params }: Params) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const conv = await ownedConversation(session.user.id, id);
  if (!conv) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const db = tryGetDb()!;
  await db.delete(conversations).where(eq(conversations.id, id));
  return Response.json({ deleted: true });
}
