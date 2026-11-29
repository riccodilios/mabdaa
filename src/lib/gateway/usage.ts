import { getDb, tryGetDb } from "@/lib/db";
import { usageRecords, providerEvents } from "@/lib/db/schema";
import type { GatewayAuthContext, GatewayResultMeta, UsageInfo } from "./types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value));
}

export async function recordUsage(params: {
  auth: GatewayAuthContext;
  meta: GatewayResultMeta;
  conversationId?: string | null;
  status: "success" | "error" | "cancelled" | "quota_exceeded" | "rate_limited";
  errorCategory?: string;
  errorMessage?: string;
  usage?: UsageInfo;
}) {
  const db = tryGetDb();
  if (!db) return;

  // Neon schema requires UUID user ids — skip persistence for ephemeral strings
  if (!isUuid(params.auth.userId)) return;
  if (params.auth.apiKeyId && !isUuid(params.auth.apiKeyId)) {
    params = {
      ...params,
      auth: { ...params.auth, apiKeyId: null },
    };
  }

  const usage = params.usage ?? params.meta.usage;
  const inputTokens = usage?.prompt_tokens ?? 0;
  const outputTokens = usage?.completion_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? inputTokens + outputTokens;

  await db.insert(usageRecords).values({
    requestId: params.meta.requestId,
    userId: params.auth.userId,
    apiKeyId: params.auth.apiKeyId ?? null,
    conversationId: params.conversationId ?? null,
    requestedModel: params.meta.requestedModel,
    actualModel: params.meta.actualModel,
    provider: params.meta.provider,
    routingBackend: params.meta.backend,
    inputTokens,
    outputTokens,
    totalTokens,
    usageEstimated: usage?.estimated ?? false,
    durationMs: params.meta.durationMs,
    status: params.status,
    errorCategory: params.errorCategory,
    errorMessage: params.errorMessage?.slice(0, 500),
    source: params.auth.source,
  });
}

export async function recordProviderEvent(params: {
  backend: string;
  eventType: string;
  error?: string;
  latencyMs?: number;
  metadata?: Record<string, unknown>;
}) {
  const db = tryGetDb();
  if (!db) return;
  await db.insert(providerEvents).values({
    backend: params.backend,
    eventType: params.eventType,
    error: params.error?.slice(0, 500),
    latencyMs: params.latencyMs,
    metadata: params.metadata ?? {},
  });
}

export async function getUsageForUser(
  userId: string,
  opts?: { limit?: number; since?: Date },
) {
  const db = tryGetDb();
  if (!db) return [];
  const { desc, eq, gte, and } = await import("drizzle-orm");
  const conditions = [eq(usageRecords.userId, userId)];
  if (opts?.since) conditions.push(gte(usageRecords.createdAt, opts.since));

  return db
    .select()
    .from(usageRecords)
    .where(and(...conditions))
    .orderBy(desc(usageRecords.createdAt))
    .limit(opts?.limit ?? 100);
}

export async function aggregateUsage(userId: string) {
  const rows = await getUsageForUser(userId, { limit: 10_000 });
  const totals = {
    requests: rows.length,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    errors: 0,
    byModel: {} as Record<string, number>,
    byBackend: {} as Record<string, number>,
  };

  for (const r of rows) {
    totals.inputTokens += r.inputTokens;
    totals.outputTokens += r.outputTokens;
    totals.totalTokens += r.totalTokens;
    if (r.status === "error") totals.errors += 1;
    const model = r.actualModel ?? r.requestedModel;
    totals.byModel[model] = (totals.byModel[model] ?? 0) + r.totalTokens;
    if (r.routingBackend) {
      totals.byBackend[r.routingBackend] =
        (totals.byBackend[r.routingBackend] ?? 0) + r.totalTokens;
    }
  }
  return totals;
}

/** Used when DB insert must use getDb (migrations/tests). */
export async function recordUsageStrict(
  ...args: Parameters<typeof recordUsage>
) {
  getDb();
  return recordUsage(...args);
}
