import { clerkClient } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { isClerkConfigured } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Soft-delete Mabdaa account and remove the Clerk user when possible. */
export async function DELETE() {
  const session = await requireSession();
  if (!session?.user && !session?.clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const clerkId = session.clerkId;
  const db = tryGetDb();

  if (db && session.user) {
    await db
      .update(users)
      .set({
        status: "deleted",
        updatedAt: new Date(),
        email: `deleted+${session.user.id}@users.mabdaa.local`,
        displayName: null,
        imageUrl: null,
      })
      .where(eq(users.id, session.user.id));
  }

  if (isClerkConfigured() && clerkId && clerkId !== "dev_guest") {
    try {
      const client = await clerkClient();
      await client.users.deleteUser(clerkId);
    } catch (e) {
      return Response.json(
        {
          error:
            e instanceof Error
              ? e.message
              : "Account marked deleted locally; Clerk delete failed",
          deletedLocally: true,
        },
        { status: 502 },
      );
    }
  }

  return Response.json({ deleted: true });
}
