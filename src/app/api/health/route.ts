import { NextResponse } from "next/server";
import {
  validateStartupConfig,
  getConfiguredBackends,
  isDatabaseConfigured,
  isClerkConfigured,
  getEnv,
} from "@/lib/env";
import { getAdapters } from "@/lib/gateway";
import { getCircuitSnapshot, probeBackend } from "@/lib/gateway";
import { getModelHealthSnapshot } from "@/lib/gateway/model-health";
import { pingDatabase } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const config = validateStartupConfig();
  const backends = getConfiguredBackends();
  const adapters = getAdapters();
  const dbPing = await pingDatabase();

  const healthChecks = await Promise.all(
    adapters.map(async (a) => {
      // Deduped and rate-limited by the circuit layer: repeated health polls do
      // not hammer providers, and only /models is used (no inference credits).
      const h = await probeBackend(a);
      return {
        type: a.type,
        name: a.name,
        ...h,
        checkedAt: h.checkedAt.toISOString(),
      };
    }),
  );

  const status =
    config.errors.length > 0
      ? "error"
      : isDatabaseConfigured() && !dbPing.ok
        ? "degraded"
        : healthChecks.some((h) => h.healthy)
          ? "ok"
          : adapters.length === 0
            ? "degraded"
            : "degraded";

  const env = getEnv();

  return NextResponse.json({
    status,
    product: "Mabdaa",
    arabicName: "مبدأ",
    timestamp: new Date().toISOString(),
    services: {
      clerk: isClerkConfigured(),
      database: isDatabaseConfigured(),
      databaseReachable: dbPing.ok,
      neonBranch: env.NEON_BRANCH ?? null,
      backends,
    },
    database: {
      configured: isDatabaseConfigured(),
      reachable: dbPing.ok,
      latencyMs: dbPing.latencyMs,
      branch: dbPing.branch ?? null,
      error: dbPing.error ?? null,
    },
    adapters: healthChecks,
    circuits: getCircuitSnapshot(),
    modelHealth: getModelHealthSnapshot(),
    warnings: config.warnings,
    errors: config.errors,
  });
}
