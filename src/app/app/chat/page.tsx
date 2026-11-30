import { ChatWorkspace } from "@/components/chat/chat-workspace";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { conversations } from "@/lib/db/schema";
import { and, count, eq } from "drizzle-orm";

export default async function NewChatPage({
  searchParams,
}: {
  searchParams?: Promise<{ temp?: string }>;
}) {
  const session = await requireSession();
  const params = (await searchParams) ?? {};
  const temporary = params.temp === "1" || params.temp === "true";
  let returning = false;

  if (session?.user && !temporary) {
    const db = tryGetDb();
    if (db) {
      const [row] = await db
        .select({ n: count() })
        .from(conversations)
        .where(
          and(
            eq(conversations.userId, session.user.id),
            eq(conversations.archived, false),
          ),
        );
      returning = (row?.n ?? 0) > 0;
    }
  }

  return (
    <ChatWorkspace
      displayName={session?.user?.displayName ?? null}
      returning={returning}
      temporary={temporary}
    />
  );
}
