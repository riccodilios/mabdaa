import { auth, currentUser } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/env";
import { syncUserFromClerk, getUserByClerkId, type AppUser } from "./users";
import { isAdmin, type Role } from "./rbac";
import type { GatewayAuthContext } from "@/lib/gateway/types";

export type SessionContext = {
  clerkId: string;
  user: AppUser | null;
  role: Role;
};

/**
 * Resolve the current Clerk session and sync the local user row.
 * When Clerk is not configured (local/dev), returns a stable guest session
 * so the workspace and test adapter can be exercised without paid auth setup.
 */
export async function requireSession(): Promise<SessionContext | null> {
  if (!isClerkConfigured()) {
    return {
      clerkId: "dev_guest",
      user: null,
      role: "user",
    };
  }

  const { userId } = await auth();
  if (!userId) return null;

  const clerkUser = await currentUser();
  const email =
    clerkUser?.primaryEmailAddress?.emailAddress ??
    clerkUser?.emailAddresses?.[0]?.emailAddress ??
    `${userId}@users.mabdaa.local`;

  const user =
    (await syncUserFromClerk({
      clerkId: userId,
      email,
      displayName:
        clerkUser?.fullName ??
        clerkUser?.username ??
        clerkUser?.firstName ??
        null,
      imageUrl: clerkUser?.imageUrl ?? null,
    })) ?? (await getUserByClerkId(userId));

  // Dev fallback when DB is offline: ephemeral user shell
  if (!user) {
    return {
      clerkId: userId,
      user: null,
      role: "user",
    };
  }

  if (user.status === "suspended" || user.status === "deleted") {
    return null;
  }

  return {
    clerkId: userId,
    user,
    role: user.role,
  };
}

export async function requireAdmin(): Promise<SessionContext | null> {
  if (!isClerkConfigured()) {
    // Local admin UI without Clerk — still never exposes secrets
    return {
      clerkId: "dev_guest",
      user: null,
      role: "super_admin",
    };
  }
  const session = await requireSession();
  if (!session || !isAdmin(session.role)) return null;
  return session;
}

export function sessionToGatewayAuth(
  session: SessionContext,
  source: "chat" | "api" = "chat",
): GatewayAuthContext {
  return {
    userId: session.user?.id ?? `clerk:${session.clerkId}`,
    clerkId: session.clerkId,
    apiKeyId: null,
    role: session.role,
    plan: session.user?.plan ?? "free",
    source,
  };
}
