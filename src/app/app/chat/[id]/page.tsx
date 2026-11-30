import { ChatWorkspace } from "@/components/chat/chat-workspace";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { conversations, messages } from "@/lib/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

export default async function ChatPage({ params }: Props) {
  const { id } = await params;
  const session = await requireSession();
  const db = tryGetDb();

  if (!db || !session?.user) {
    return (
      <ChatWorkspace
        conversationId={id}
        displayName={session?.user?.displayName ?? null}
      />
    );
  }

  const [conv] = await db
    .select()
    .from(conversations)
    .where(
      and(eq(conversations.id, id), eq(conversations.userId, session.user.id)),
    )
    .limit(1);

  if (!conv) notFound();

  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));

  return (
    <ChatWorkspace
      conversationId={id}
      displayName={session.user.displayName ?? null}
      returning
      initialModel={conv.modelId ?? ""}
      initialMessages={msgs
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          content: m.content,
        }))}
    />
  );
}
