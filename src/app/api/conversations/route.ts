import { z } from "zod";
import { and, desc, eq, ilike } from "drizzle-orm";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { conversations } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = tryGetDb();
  if (!db) return Response.json({ conversations: [] });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q");
  const archived = searchParams.get("archived") === "true";

  const conditions = [
    eq(conversations.userId, session.user.id),
    eq(conversations.archived, archived),
  ];
  if (q) conditions.push(ilike(conversations.title, `%${q}%`));

  const rows = await db
    .select()
    .from(conversations)
    .where(and(...conditions))
    .orderBy(desc(conversations.updatedAt))
    .limit(100);

  return Response.json({ conversations: rows });
}

const createSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  modelId: z.string().optional(),
  projectId: z.string().uuid().optional().nullable(),
});

export async function POST(req: Request) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = tryGetDb();
  if (!db) {
    return Response.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const parsed = createSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }

  const [created] = await db
    .insert(conversations)
    .values({
      userId: session.user.id,
      title: parsed.data.title ?? "New conversation",
      modelId: parsed.data.modelId,
      projectId: parsed.data.projectId ?? null,
    })
    .returning();

  return Response.json({ conversation: created });
}
