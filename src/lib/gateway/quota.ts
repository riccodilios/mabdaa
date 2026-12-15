import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, tryGetDb } from "@/lib/db";
import { platformUsage, quotas } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";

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

function utcDayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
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
      rateLimitRpm: 0,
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Stats-only pre-flight hook. Mabdaa never denies requests based on credits,
 * tokens, request counts, or RPM; this only advances the displayed counters.
 */
export async function checkAndReserveRequest(
  userId: string,
): Promise<QuotaCheckResult> {
  const db = tryGetDb();
  if (!db || !UUID_RE.test(userId)) {
    return { allowed: true };
  }

  const existing = await ensureUserQuota(userId);
  const row = await maybeResetPeriods(existing);
  await db
    .update(quotas)
    .set({
      dailyRequestsUsed: row.dailyRequestsUsed + 1,
      monthlyRequestsUsed: row.monthlyRequestsUsed + 1,
      updatedAt: new Date(),
    })
    .where(eq(quotas.id, row.id));

  return { allowed: true };
}

/**
 * Record usage stats after a completion. Never blocks or caps anything.
 */
export async function consumeQuota(
  userId: string,
  tokens: number,
): Promise<void> {
  const db = tryGetDb();
  if (!db) return;

  const safeTokens = Number.isFinite(tokens) && tokens > 0 ? tokens : 0;
  const dayKey = utcDayKey();
  await db
    .insert(platformUsage)
    .values({ dayKey, requestsUsed: 1, tokensUsed: safeTokens })
    .onConflictDoUpdate({
      target: platformUsage.dayKey,
      set: {
        requestsUsed: sql`${platformUsage.requestsUsed} + 1`,
        tokensUsed: sql`${platformUsage.tokensUsed} + ${safeTokens}`,
        updatedAt: new Date(),
      },
    });

  if (!UUID_RE.test(userId)) return;

  const existing = await ensureUserQuota(userId);
  const row = await maybeResetPeriods(existing);
  await db
    .update(quotas)
    .set({
      dailyTokensUsed: row.dailyTokensUsed + safeTokens,
      monthlyTokensUsed: row.monthlyTokensUsed + safeTokens,
      dailyRequestsUsed: row.dailyRequestsUsed + 1,
      monthlyRequestsUsed: row.monthlyRequestsUsed + 1,
      updatedAt: new Date(),
    })
    .where(eq(quotas.id, row.id));
}

export async function getUserQuotaSummary(userId: string) {
  const db = tryGetDb();
  if (!db) return null;
  const existing = await ensureUserQuota(userId);
  return maybeResetPeriods(existing);
}

/**
 * Legacy no-op: Mabdaa has no customer credit/quota caps. Kept for callers
 * that still import it.
 */
export function assertQuotaAllowed(_result: QuotaCheckResult) {
  // Intentionally never throws.
}
