import { createHash } from "crypto";
import { sql } from "drizzle-orm";
import { tryGetDb } from "@/lib/db";
import { rateLimits } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { GatewayError, type GatewayAuthContext } from "@/lib/gateway/types";

export type RateLimitScope = "api_key" | "account" | "ip" | "global";

export type RateLimitBucketResult = {
  scope: RateLimitScope;
  limit: number;
  remaining: number;
  resetAt: number;
  used: number;
};

export type RateLimitOutcome = {
  allowed: boolean;
  /** The most constrained bucket drives the public headers. */
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
  scope: RateLimitScope | null;
  buckets: RateLimitBucketResult[];
};

type MemoryWindow = { windowStart: number; count: number };
const memoryWindows = new Map<string, MemoryWindow>();
let warnedAboutSharedFallback = false;

function windowMs(): number {
  return Math.max(1_000, getEnv().MABDAA_RATE_LIMIT_WINDOW_MS);
}

function windowStartFor(now: number): number {
  const size = windowMs();
  return Math.floor(now / size) * size;
}

function memoryIncrement(bucket: string, start: number): number {
  const existing = memoryWindows.get(bucket);
  if (!existing || existing.windowStart !== start) {
    memoryWindows.set(bucket, { windowStart: start, count: 1 });
    return 1;
  }
  existing.count += 1;
  return existing.count;
}

async function sharedIncrement(bucket: string, start: number): Promise<number | null> {
  const db = tryGetDb();
  if (!db) return null;
  try {
    const [row] = await db
      .insert(rateLimits)
      .values({
        bucket,
        windowStart: new Date(start),
        count: 1,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [rateLimits.bucket, rateLimits.windowStart],
        set: {
          count: sql`${rateLimits.count} + 1`,
          updatedAt: new Date(),
        },
      })
      .returning({ count: rateLimits.count });
    return row?.count ?? 1;
  } catch (err) {
    // A missing table must not take the API down. Fall back to the isolate
    // counter and log once so operators can apply drizzle/0001_rate_limits.sql.
    if (!warnedAboutSharedFallback) {
      warnedAboutSharedFallback = true;
      console.warn(
        JSON.stringify({
          level: "warn",
          scope: "rate_limit",
          message:
            "Shared rate-limit store unavailable; using per-instance counters. Apply drizzle/0001_rate_limits.sql.",
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
    return null;
  }
}

async function consumeBucket(params: {
  bucket: string;
  scope: RateLimitScope;
  limit: number;
  now: number;
}): Promise<RateLimitBucketResult | null> {
  if (params.limit <= 0) return null;
  const start = windowStartFor(params.now);
  const shared = await sharedIncrement(params.bucket, start);
  const used = shared ?? memoryIncrement(params.bucket, start);
  return {
    scope: params.scope,
    limit: params.limit,
    used,
    remaining: Math.max(0, params.limit - used),
    resetAt: start + windowMs(),
  };
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("cf-connecting-ip") ??
    "unknown"
  );
}

function ipBucket(ip: string): string {
  const hash = createHash("sha256").update(ip).digest("hex").slice(0, 32);
  return `ip:${hash}`;
}

function pickMostConstrained(
  buckets: RateLimitBucketResult[],
  now: number,
): RateLimitBucketResult | null {
  if (buckets.length === 0) return null;
  return [...buckets].sort((a, b) => {
    const aRatio = a.used / a.limit;
    const bRatio = b.used / b.limit;
    if (aRatio !== bRatio) return bRatio - aRatio;
    return a.resetAt - b.resetAt;
  })[0]!;
}

/**
 * Consume one unit from every applicable scope. This is deliberately
 * fail-closed for the customer limit: a denied scope returns 429 with the
 * actual window reset time.
 */
export async function consumeRateLimit(
  auth: GatewayAuthContext,
  req: Request,
): Promise<RateLimitOutcome> {
  const env = getEnv();
  const now = Date.now();
  const buckets: RateLimitBucketResult[] = [];

  if (env.MABDAA_RATE_LIMIT_ENABLED) {
    const keyLimit =
      auth.rateLimitRpm ??
      env.MABDAA_API_KEY_RATE_LIMIT_RPM ??
      env.DEFAULT_RATE_LIMIT_RPM;

    if (auth.apiKeyId) {
      const key = await consumeBucket({
        bucket: `key:${auth.apiKeyId}`,
        scope: "api_key",
        limit: keyLimit,
        now,
      });
      if (key) buckets.push(key);
    }

    // Account scope: always for session traffic; only when explicitly
    // configured for API keys so a custom key limit is not silently halved.
    const accountLimit = auth.apiKeyId
      ? (env.MABDAA_ACCOUNT_RATE_LIMIT_RPM ?? env.DEFAULT_RATE_LIMIT_RPM)
      : (env.MABDAA_ACCOUNT_RATE_LIMIT_RPM ?? keyLimit);
    if (
      accountLimit > 0 &&
      (!auth.apiKeyId || env.MABDAA_ACCOUNT_RATE_LIMIT_RPM !== undefined)
    ) {
      const account = await consumeBucket({
        bucket: `account:${auth.userId}`,
        scope: "account",
        limit: accountLimit,
        now,
      });
      if (account) buckets.push(account);
    }

    if (env.MABDAA_IP_RATE_LIMIT_RPM > 0) {
      const ip = await consumeBucket({
        bucket: ipBucket(clientIp(req)),
        scope: "ip",
        limit: env.MABDAA_IP_RATE_LIMIT_RPM,
        now,
      });
      if (ip) buckets.push(ip);
    }

    if (env.MABDAA_GLOBAL_RATE_LIMIT_RPM > 0) {
      const global = await consumeBucket({
        bucket: "global",
        scope: "global",
        limit: env.MABDAA_GLOBAL_RATE_LIMIT_RPM,
        now,
      });
      if (global) buckets.push(global);
    }
  }

  if (buckets.length === 0) {
    return {
      allowed: true,
      limit: 0,
      remaining: 0,
      resetAt: now + windowMs(),
      retryAfterSeconds: 0,
      scope: null,
      buckets: [],
    };
  }

  const denied = buckets.filter((b) => b.used > b.limit);
  const governing = denied[0] ?? pickMostConstrained(buckets, now)!;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((governing.resetAt - now) / 1000),
  );

  return {
    allowed: denied.length === 0,
    limit: governing.limit,
    remaining: governing.remaining,
    resetAt: governing.resetAt,
    retryAfterSeconds,
    scope: governing.scope,
    buckets,
  };
}

export function rateLimitHeaders(result: RateLimitOutcome): Record<string, string> {
  if (!result.scope) return {};
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.floor(result.resetAt / 1000)),
    "X-RateLimit-Scope": result.scope,
  };
}

export function assertRateLimitAllowed(result: RateLimitOutcome): void {
  if (result.allowed) return;
  throw new GatewayError(
    "Rate limit exceeded. Please retry later.",
    429,
    "rate_limit",
    false,
    {
      code: "rate_limit_exceeded",
      retryAfterSeconds: result.retryAfterSeconds,
      scope: result.scope,
    },
  );
}

/** Test helper */
export function resetRateLimitsForTests() {
  memoryWindows.clear();
  warnedAboutSharedFallback = false;
}
