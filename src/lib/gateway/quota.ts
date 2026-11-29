import { and, eq, isNull } from "drizzle-orm";
import { getDb, tryGetDb } from "@/lib/db";
import { quotas } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { GatewayError } from "./types";

export type QuotaCheckResult = {
  allowed: boolean;
  reason?: string;
  remaining?: {
    dailyTokens: number;
    monthlyTokens: number;
    dailyRequests: number;
    monthlyRequests: number;
  };
};

function startOfNextDay(d = new Date()) {
  const n = new Date(d);
  n.setUTCHours(24, 0, 0, 0);
  return n;
}

function startOfNextMonth(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
}

async function ensureUserQuota(userId: string) {
  const db = getDb();
  const existing = await db
    .select()
    .from(quotas)
    .where(and(eq(quotas.userId, userId), isNull(quotas.apiKeyId)))
    .limit(1);

  if (existing[0]) return existing[0];

  const env = getEnv();
  const now = new Date();
  const [created] = await db
    .insert(quotas)
    .values({
      userId,
      dailyTokenLimit: env.DEFAULT_DAILY_TOKEN_LIMIT,
      monthlyTokenLimit: env.DEFAULT_MONTHLY_TOKEN_LIMIT,
      dailyRequestLimit: env.DEFAULT_DAILY_REQUEST_LIMIT,
      monthlyRequestLimit: env.DEFAULT_MONTHLY_REQUEST_LIMIT,
      rateLimitRpm: env.DEFAULT_RATE_LIMIT_RPM,
      dailyResetAt: startOfNextDay(now),
      monthlyResetAt: startOfNextMonth(now),
    })
    .returning();

  return created;
}

async function maybeResetPeriods(row: typeof quotas.$inferSelect) {
  const now = new Date();
  const updates: Partial<typeof quotas.$inferInsert> = {};
  let changed = false;

  if (row.dailyResetAt <= now) {
    updates.dailyTokensUsed = 0;
    updates.dailyRequestsUsed = 0;
    updates.dailyResetAt = startOfNextDay(now);
    changed = true;
  }
  if (row.monthlyResetAt <= now) {
    updates.monthlyTokensUsed = 0;
    updates.monthlyRequestsUsed = 0;
    updates.monthlyResetAt = startOfNextMonth(now);
    changed = true;
  }

  if (!changed) return row;

  const db = getDb();
  const [updated] = await db
    .update(quotas)
    .set({ ...updates, updatedAt: now })
    .where(eq(quotas.id, row.id))
    .returning();
  return updated;
}

/**
 * Pre-flight quota check. Does not reserve tokens yet —
 * `consumeQuota` is called after the request with actual usage.
 * Request counters are incremented atomically at check time to reduce race abuse.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function checkAndReserveRequest(userId: string): Promise<QuotaCheckResult> {
  const db = tryGetDb();
  if (!db) {
    // Without DB, allow in development only with soft warning path
    return { allowed: true };
  }
  if (!UUID_RE.test(userId)) {
    // Ephemeral auth contexts without Neon-backed users
    return { allowed: true };
  }

  let row = await ensureUserQuota(userId);
  row = await maybeResetPeriods(row);

  if (row.dailyRequestsUsed >= row.dailyRequestLimit) {
    return { allowed: false, reason: "Daily request limit exceeded" };
  }
  if (row.monthlyRequestsUsed >= row.monthlyRequestLimit) {
    return { allowed: false, reason: "Monthly request limit exceeded" };
  }
  if (row.dailyTokensUsed >= row.dailyTokenLimit) {
    return { allowed: false, reason: "Daily token limit exceeded" };
  }
  if (row.monthlyTokensUsed >= row.monthlyTokenLimit) {
    return { allowed: false, reason: "Monthly token limit exceeded" };
  }

  // Atomic-ish increment of request counters (single-row update)
  const [updated] = await db
    .update(quotas)
    .set({
      dailyRequestsUsed: row.dailyRequestsUsed + 1,
      monthlyRequestsUsed: row.monthlyRequestsUsed + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(quotas.id, row.id),
        eq(quotas.dailyRequestsUsed, row.dailyRequestsUsed),
        eq(quotas.monthlyRequestsUsed, row.monthlyRequestsUsed),
      ),
    )
    .returning();

  if (!updated) {
    // Concurrent modification — recheck once
    return checkAndReserveRequest(userId);
  }

  return {
    allowed: true,
    remaining: {
      dailyTokens: Math.max(0, updated.dailyTokenLimit - updated.dailyTokensUsed),
      monthlyTokens: Math.max(
        0,
        updated.monthlyTokenLimit - updated.monthlyTokensUsed,
      ),
      dailyRequests: Math.max(
        0,
        updated.dailyRequestLimit - updated.dailyRequestsUsed,
      ),
      monthlyRequests: Math.max(
        0,
        updated.monthlyRequestLimit - updated.monthlyRequestsUsed,
      ),
    },
  };
}

export async function consumeQuota(
  userId: string,
  tokens: number,
): Promise<void> {
  const db = tryGetDb();
  if (!db || tokens <= 0) return;

  let row = await ensureUserQuota(userId);
  row = await maybeResetPeriods(row);

  await db
    .update(quotas)
    .set({
      dailyTokensUsed: row.dailyTokensUsed + tokens,
      monthlyTokensUsed: row.monthlyTokensUsed + tokens,
      updatedAt: new Date(),
    })
    .where(eq(quotas.id, row.id));
}

export async function getUserQuotaSummary(userId: string) {
  const db = tryGetDb();
  if (!db) return null;
  let row = await ensureUserQuota(userId);
  row = await maybeResetPeriods(row);
  return row;
}

export function assertQuotaAllowed(result: QuotaCheckResult) {
  if (!result.allowed) {
    throw new GatewayError(
      result.reason ?? "Quota exceeded",
      429,
      "quota",
      false,
    );
  }
}
