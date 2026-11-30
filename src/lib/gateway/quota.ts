import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, tryGetDb } from "@/lib/db";
import { platformUsage, quotas } from "@/lib/db/schema";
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

function utcDayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

/** In-process RPM windows (per isolate — soft protection; Neon holds durable caps). */
const rpmWindows = new Map<string, number[]>();

function checkRpm(userId: string, rpm: number): boolean {
  if (rpm <= 0) return true;
  const now = Date.now();
  const windowMs = 60_000;
  const prev = rpmWindows.get(userId) ?? [];
  const recent = prev.filter((t) => now - t < windowMs);
  if (recent.length >= rpm) {
    rpmWindows.set(userId, recent);
    return false;
  }
  recent.push(now);
  rpmWindows.set(userId, recent);
  return true;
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

async function checkAndReserveGlobal(): Promise<QuotaCheckResult> {
  const env = getEnv();
  if (!env.MABDAA_ENFORCE_GLOBAL_QUOTAS) {
    return { allowed: true };
  }

  const db = tryGetDb();
  if (!db) return { allowed: true };

  const dayKey = utcDayKey();
  const reqLimit = env.MABDAA_GLOBAL_DAILY_REQUEST_LIMIT;
  const tokLimit = env.MABDAA_GLOBAL_DAILY_TOKEN_LIMIT;

  await db
    .insert(platformUsage)
    .values({ dayKey, requestsUsed: 0, tokensUsed: 0 })
    .onConflictDoNothing();

  const rows = await db
    .select()
    .from(platformUsage)
    .where(eq(platformUsage.dayKey, dayKey))
    .limit(1);
  const row = rows[0];
  if (!row) return { allowed: true };

  if (row.requestsUsed >= reqLimit) {
    return {
      allowed: false,
      reason: "Global daily request budget exhausted",
    };
  }
  if (row.tokensUsed >= tokLimit) {
    return {
      allowed: false,
      reason: "Global daily token budget exhausted",
    };
  }

  const [updated] = await db
    .update(platformUsage)
    .set({
      requestsUsed: row.requestsUsed + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(platformUsage.dayKey, dayKey),
        eq(platformUsage.requestsUsed, row.requestsUsed),
      ),
    )
    .returning();

  if (!updated) {
    return checkAndReserveGlobal();
  }

  return { allowed: true };
}

/**
 * Pre-flight quota check. Does not reserve tokens yet —
 * `consumeQuota` is called after the request with actual usage.
 * Request counters are incremented atomically at check time to reduce race abuse.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function checkAndReserveRequest(
  userId: string,
): Promise<QuotaCheckResult> {
  const env = getEnv();
  const global = await checkAndReserveGlobal();
  if (!global.allowed) return global;

  const db = tryGetDb();
  if (!db) {
    return { allowed: true };
  }
  if (!UUID_RE.test(userId)) {
    return { allowed: true };
  }

  let row = await ensureUserQuota(userId);
  row = await maybeResetPeriods(row);

  // Free open-source mode: record usage, don't block on Mabdaa quotas.
  if (!env.MABDAA_ENFORCE_USER_QUOTAS) {
    await db
      .update(quotas)
      .set({
        dailyRequestsUsed: row.dailyRequestsUsed + 1,
        monthlyRequestsUsed: row.monthlyRequestsUsed + 1,
        updatedAt: new Date(),
      })
      .where(eq(quotas.id, row.id));

    return {
      allowed: true,
      remaining: {
        dailyTokens: Number.MAX_SAFE_INTEGER,
        monthlyTokens: Number.MAX_SAFE_INTEGER,
        dailyRequests: Number.MAX_SAFE_INTEGER,
        monthlyRequests: Number.MAX_SAFE_INTEGER,
      },
    };
  }

  if (!checkRpm(userId, row.rateLimitRpm)) {
    return { allowed: false, reason: "Rate limit (requests per minute) exceeded" };
  }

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

  const dayKey = utcDayKey();
  await db
    .insert(platformUsage)
    .values({ dayKey, requestsUsed: 0, tokensUsed: tokens })
    .onConflictDoUpdate({
      target: platformUsage.dayKey,
      set: {
        tokensUsed: sql`${platformUsage.tokensUsed} + ${tokens}`,
        updatedAt: new Date(),
      },
    });

  if (!UUID_RE.test(userId)) return;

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
