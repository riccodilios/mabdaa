import { desc, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import {
  users,
  usageRecords,
  models,
  routingBackends,
  providerEvents,
} from "@/lib/db/schema";
import { getAdapters, getCircuitSnapshot } from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireAdmin();
  if (!session) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = tryGetDb();
  const adapters = getAdapters();
  const health = await Promise.all(
    adapters.map(async (a) => {
      const h = await a.healthCheck();
      return {
        type: a.type,
        name: a.name,
        healthy: h.healthy,
        latencyMs: h.latencyMs,
        message: h.message,
        // Never expose credentials or internal secrets
      };
    }),
  );

  if (!db) {
    return Response.json({
      users: 0,
      models: 0,
      usage: { requests: 0, tokens: 0 },
      backends: health,
      circuits: getCircuitSnapshot(),
      recentEvents: [],
      warning: "Database not configured",
    });
  }

  const [userCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users);
  const [modelCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(models);
  const [usageAgg] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${usageRecords.totalTokens}),0)::int`,
    })
    .from(usageRecords);

  const recentEvents = await db
    .select()
    .from(providerEvents)
    .orderBy(desc(providerEvents.createdAt))
    .limit(20);

  const backends = await db.select().from(routingBackends);

  return Response.json({
    users: userCount?.count ?? 0,
    models: modelCount?.count ?? 0,
    usage: {
      requests: usageAgg?.requests ?? 0,
      tokens: usageAgg?.tokens ?? 0,
    },
    backends: health,
    routingBackends: backends.map((b) => ({
      id: b.id,
      name: b.name,
      type: b.type,
      priority: b.priority,
      enabled: b.enabled,
      healthStatus: b.healthStatus,
      // baseUrl shown as host-only for ops, strip credentials if any
      baseUrlConfigured: Boolean(b.baseUrl),
    })),
    circuits: getCircuitSnapshot(),
    recentEvents,
  });
}
