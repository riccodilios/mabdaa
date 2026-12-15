import { and, eq, isNull } from "drizzle-orm";
import { tryGetDb } from "@/lib/db";
import { apiKeys, users } from "@/lib/db/schema";
import {
  extractPrefix,
  hashApiKey,
  hashesEqual,
} from "@/lib/api-keys/crypto";
import type { GatewayAuthContext } from "@/lib/gateway/types";
import { GatewayError } from "@/lib/gateway/types";

/**
 * Authenticate an Mabdaa API key (Bearer token).
 * Keys authenticate against Mabdaa only — never against upstream providers.
 */
export async function authenticateApiKey(
  authorizationHeader: string | null,
): Promise<GatewayAuthContext> {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    throw new GatewayError("Missing API key", 401, "auth", false);
  }

  const plaintext = authorizationHeader.slice("Bearer ".length).trim();
  if (!plaintext) {
    throw new GatewayError("Missing API key", 401, "auth", false);
  }

  const prefix = extractPrefix(plaintext);
  if (!prefix) {
    throw new GatewayError("Invalid API key", 401, "auth", false);
  }

  const db = tryGetDb();
  if (!db) {
    throw new GatewayError(
      "API authentication is unavailable because the database is not configured.",
      503,
      "unavailable",
      false,
      { code: "auth_unavailable" },
    );
  }

  const rows = await db
    .select({
      key: apiKeys,
      user: users,
    })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(and(eq(apiKeys.keyPrefix, prefix), isNull(apiKeys.revokedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new GatewayError("Invalid API key", 401, "auth", false);
  }

  const expectedHash = hashApiKey(plaintext);
  if (!hashesEqual(expectedHash, row.key.keyHash)) {
    throw new GatewayError("Invalid API key", 401, "auth", false);
  }

  if (row.key.expiresAt && row.key.expiresAt < new Date()) {
    throw new GatewayError("API key expired", 401, "auth", false);
  }

  if (row.user.status !== "active") {
    throw new GatewayError("Account suspended", 403, "auth", false);
  }

  // Update last used; never fail authentication if this best-effort write fails.
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, row.key.id))
    .catch(() => undefined);

  const restrictions = row.key.modelRestrictions ?? [];
  const permModels = row.key.permissions?.models ?? ["*"];

  return {
    userId: row.user.id,
    apiKeyId: row.key.id,
    role: row.user.role,
    plan: row.user.plan,
    source: "api",
    allowedModels:
      restrictions.length > 0
        ? restrictions
        : permModels.includes("*")
          ? ["*"]
          : permModels,
    rateLimitRpm: row.key.rateLimitRpm ?? null,
  };
}
