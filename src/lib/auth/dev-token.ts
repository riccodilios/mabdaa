import { eq } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { tryGetDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { GatewayError, type GatewayAuthContext } from "@/lib/gateway/types";

const DEV_CLERK_ID = "dev_token";
const DEV_EMAIL = "dev-token@mabdaa.local";

/**
 * Authenticate the optional development bearer token.
 * Active only when NODE_ENV !== "production" and MABDAA_DEV_API_KEY is set.
 * When Neon is configured, upserts a durable synthetic user so usage/quota FKs work.
 */
export async function tryAuthenticateDevToken(
  authorizationHeader: string | null,
): Promise<GatewayAuthContext | null> {
  const env = getEnv();
  if (env.NODE_ENV === "production") return null;
  if (!env.MABDAA_DEV_API_KEY) return null;
  if (!authorizationHeader?.startsWith("Bearer ")) return null;

  const token = authorizationHeader.slice("Bearer ".length).trim();
  if (!token || token !== env.MABDAA_DEV_API_KEY) return null;

  const userId = await ensureDevUserId();

  return {
    userId,
    clerkId: DEV_CLERK_ID,
    apiKeyId: null,
    role: "user",
    plan: "free",
    source: "api",
    allowedModels: ["*"],
  };
}

async function ensureDevUserId(): Promise<string> {
  const db = tryGetDb();
  if (!db) return "00000000-0000-4000-8000-000000000001";

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, DEV_CLERK_ID))
    .limit(1);
  if (existing[0]) return existing[0].id;

  try {
    const [created] = await db
      .insert(users)
      .values({
        clerkId: DEV_CLERK_ID,
        email: DEV_EMAIL,
        displayName: "Mabdaa Dev Token",
        role: "user",
        status: "active",
        plan: "free",
      })
      .returning();
    return created.id;
  } catch {
    const again = await db
      .select()
      .from(users)
      .where(eq(users.clerkId, DEV_CLERK_ID))
      .limit(1);
    if (again[0]) return again[0].id;
    throw new GatewayError(
      "Failed to provision development user in Neon",
      500,
      "server_error",
      false,
    );
  }
}

export async function requireDevOrThrow(
  authorizationHeader: string | null,
): Promise<GatewayAuthContext> {
  const auth = await tryAuthenticateDevToken(authorizationHeader);
  if (!auth) {
    throw new GatewayError("Unauthorized", 401, "auth", false);
  }
  return auth;
}
