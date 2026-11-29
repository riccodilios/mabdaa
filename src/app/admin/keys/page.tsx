import { desc } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";
import { maskKey } from "@/lib/api-keys/crypto";

export const dynamic = "force-dynamic";

export default async function AdminKeysPage() {
  await requireAdmin();
  const db = tryGetDb();
  const rows = db
    ? await db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt)).limit(100)
    : [];

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        API keys
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Prefixes only — hashes and secrets are never shown.
      </p>
      <ul className="mt-6 space-y-2 text-sm">
        {rows.map((k) => (
          <li key={k.id} className="flex justify-between border-b border-[var(--mabdaa-border-subtle)] py-2">
            <span>
              {k.name} · {maskKey(k.keyPrefix)}
            </span>
            <span className="text-[var(--mabdaa-text-muted)]">
              {k.revokedAt ? "revoked" : "active"}
            </span>
          </li>
        ))}
        {rows.length === 0 ? (
          <li className="text-[var(--mabdaa-text-muted)]">No keys.</li>
        ) : null}
      </ul>
    </div>
  );
}
