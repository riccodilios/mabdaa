import { z } from "zod";
import { and, eq, isNull, desc } from "drizzle-orm";
import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";
import { generateApiKey, maskKey } from "@/lib/api-keys/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().min(1).max(100),
  expiresAt: z.string().datetime().optional().nullable(),
  modelRestrictions: z.array(z.string()).optional(),
  rateLimitRpm: z.number().int().positive().optional(),
  dailyTokenLimit: z.number().int().positive().optional(),
  monthlyTokenLimit: z.number().int().positive().optional(),
});

export async function GET() {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = tryGetDb();
  if (!db) {
    return Response.json({ keys: [], warning: "Database not configured" });
  }

  const rows = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      permissions: apiKeys.permissions,
      modelRestrictions: apiKeys.modelRestrictions,
      rateLimitRpm: apiKeys.rateLimitRpm,
      expiresAt: apiKeys.expiresAt,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, session.user.id))
    .orderBy(desc(apiKeys.createdAt));

  return Response.json({
    keys: rows.map((k) => ({
      ...k,
      masked: maskKey(k.keyPrefix),
      // Never return hash or plaintext
    })),
  });
}

export async function POST(req: Request) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = tryGetDb();
  if (!db) {
    return Response.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }

  const generated = generateApiKey();
  const [created] = await db
    .insert(apiKeys)
    .values({
      userId: session.user.id,
      name: parsed.data.name,
      keyPrefix: generated.prefix,
      keyHash: generated.hash,
      modelRestrictions: parsed.data.modelRestrictions ?? [],
      rateLimitRpm: parsed.data.rateLimitRpm,
      dailyTokenLimit: parsed.data.dailyTokenLimit,
      monthlyTokenLimit: parsed.data.monthlyTokenLimit,
      expiresAt: parsed.data.expiresAt
        ? new Date(parsed.data.expiresAt)
        : null,
    })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      createdAt: apiKeys.createdAt,
    });

  return Response.json({
    key: {
      ...created,
      // Plaintext shown ONLY once
      secret: generated.plaintext,
      warning: "Store this key securely. It will not be shown again.",
    },
  });
}

export async function DELETE(req: Request) {
  const session = await requireSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = tryGetDb();
  if (!db) {
    return Response.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "Missing id" }, { status: 400 });
  }

  const [revoked] = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiKeys.id, id),
        eq(apiKeys.userId, session.user.id),
        isNull(apiKeys.revokedAt),
      ),
    )
    .returning({ id: apiKeys.id });

  if (!revoked) {
    return Response.json({ error: "Key not found" }, { status: 404 });
  }

  return Response.json({ revoked: true, id: revoked.id });
}
