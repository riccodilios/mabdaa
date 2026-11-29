import { eq } from "drizzle-orm";
import { tryGetDb } from "@/lib/db";
import { users, quotas } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { parseSuperAdminIds, type Role } from "./rbac";

export type AppUser = typeof users.$inferSelect;

export async function syncUserFromClerk(params: {
  clerkId: string;
  email: string;
  displayName?: string | null;
  imageUrl?: string | null;
}): Promise<AppUser | null> {
  const db = tryGetDb();
  if (!db) return null;

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, params.clerkId))
    .limit(1);

  const superAdmins = parseSuperAdminIds(getEnv().MABDAA_SUPER_ADMIN_CLERK_IDS);
  const bootstrapRole: Role = superAdmins.has(params.clerkId)
    ? "super_admin"
    : "user";

  if (existing[0]) {
    const role =
      bootstrapRole === "super_admin" && existing[0].role !== "super_admin"
        ? "super_admin"
        : existing[0].role;

    const [updated] = await db
      .update(users)
      .set({
        email: params.email,
        displayName: params.displayName ?? existing[0].displayName,
        imageUrl: params.imageUrl ?? existing[0].imageUrl,
        role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing[0].id))
      .returning();
    return updated;
  }

  const env = getEnv();
  const [created] = await db
    .insert(users)
    .values({
      clerkId: params.clerkId,
      email: params.email,
      displayName: params.displayName,
      imageUrl: params.imageUrl,
      role: bootstrapRole,
    })
    .returning();

  await db.insert(quotas).values({
    userId: created.id,
    dailyTokenLimit: env.DEFAULT_DAILY_TOKEN_LIMIT,
    monthlyTokenLimit: env.DEFAULT_MONTHLY_TOKEN_LIMIT,
    dailyRequestLimit: env.DEFAULT_DAILY_REQUEST_LIMIT,
    monthlyRequestLimit: env.DEFAULT_MONTHLY_REQUEST_LIMIT,
    rateLimitRpm: env.DEFAULT_RATE_LIMIT_RPM,
  });

  return created;
}

export async function getUserByClerkId(
  clerkId: string,
): Promise<AppUser | null> {
  const db = tryGetDb();
  if (!db) return null;
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, clerkId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getUserById(id: string): Promise<AppUser | null> {
  const db = tryGetDb();
  if (!db) return null;
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}
