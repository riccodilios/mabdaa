import { desc, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { usageRecords } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function AdminUsagePage() {
  await requireAdmin();
  const db = tryGetDb();

  const agg = db
    ? await db
        .select({
          requests: sql<number>`count(*)::int`,
          tokens: sql<number>`coalesce(sum(${usageRecords.totalTokens}),0)::int`,
          errors: sql<number>`count(*) filter (where ${usageRecords.status} = 'error')::int`,
        })
        .from(usageRecords)
    : [{ requests: 0, tokens: 0, errors: 0 }];

  const recent = db
    ? await db
        .select()
        .from(usageRecords)
        .orderBy(desc(usageRecords.createdAt))
        .limit(50)
    : [];

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        Global usage
      </h1>
      <div className="mt-6 flex gap-6 text-sm">
        <span>Requests: {agg[0]?.requests ?? 0}</span>
        <span>Tokens: {agg[0]?.tokens ?? 0}</span>
        <span>Errors: {agg[0]?.errors ?? 0}</span>
      </div>
      <table className="mt-6 w-full text-left text-xs">
        <thead className="text-[var(--mabdaa-text-muted)]">
          <tr>
            <th className="py-2">Time</th>
            <th>User</th>
            <th>Model</th>
            <th>Backend</th>
            <th>Tokens</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((r) => (
            <tr key={r.id} className="border-t border-[var(--mabdaa-border-subtle)]">
              <td className="py-2 whitespace-nowrap">
                {r.createdAt.toISOString()}
              </td>
              <td className="font-mono">{r.userId.slice(0, 8)}</td>
              <td>{r.requestedModel}</td>
              <td>{r.routingBackend}</td>
              <td>{r.totalTokens}</td>
              <td>{r.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
