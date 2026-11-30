import { AppSidebar } from "@/components/app/sidebar";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { conversations } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { isClerkConfigured } from "@/lib/env";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const clerkOk = isClerkConfigured();

  if (clerkOk) {
    const { userId } = await auth();
    if (!userId) redirect("/sign-in");
  }

  const session = clerkOk ? await requireSession() : null;

  let recent: Array<{ id: string; title: string }> = [];
  if (session?.user) {
    const db = tryGetDb();
    if (db) {
      recent = await db
        .select({ id: conversations.id, title: conversations.title })
        .from(conversations)
        .where(
          and(
            eq(conversations.userId, session.user.id),
            eq(conversations.archived, false),
          ),
        )
        .orderBy(desc(conversations.updatedAt))
        .limit(30);
    }
  }

  if (clerkOk && !session) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold">Account unavailable</h1>
          <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
            Your Mabdaa account is suspended or unavailable. Sign out and
            contact support if this looks wrong.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden overscroll-none md:flex-row">
      <AppSidebar conversations={recent} />
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        {!clerkOk ? (
          <div className="border-b border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-muted)] px-4 py-2 text-xs text-[var(--mabdaa-text-muted)]">
            Clerk is not configured — UI is available for local development.
          </div>
        ) : null}
        <div className="min-h-0 w-full flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
