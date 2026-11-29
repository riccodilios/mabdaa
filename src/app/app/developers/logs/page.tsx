import { requireSession } from "@/lib/auth/session";
import { getUsageForUser } from "@/lib/gateway";

export const dynamic = "force-dynamic";

export default async function DevLogsPage() {
  const session = await requireSession();
  const rows = session?.user
    ? await getUsageForUser(session.user.id, { limit: 50 })
    : [];

  return (
    <div className="mx-auto max-w-4xl p-6">
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Request logs
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Recent inference requests (chat + API). Prompt content is not stored
        here.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-[var(--mabdaa-text-muted)]">
            <tr>
              <th className="py-2 pr-4">Time</th>
              <th className="py-2 pr-4">Source</th>
              <th className="py-2 pr-4">Model</th>
              <th className="py-2 pr-4">Backend</th>
              <th className="py-2 pr-4">Tokens</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-[var(--mabdaa-border-subtle)]">
                <td className="py-2 pr-4 whitespace-nowrap">
                  {r.createdAt.toISOString()}
                </td>
                <td className="py-2 pr-4">{r.source}</td>
                <td className="py-2 pr-4 font-mono text-xs">
                  {r.actualModel ?? r.requestedModel}
                </td>
                <td className="py-2 pr-4">{r.routingBackend}</td>
                <td className="py-2 pr-4">{r.totalTokens}</td>
                <td className="py-2">{r.status}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-6 text-[var(--mabdaa-text-muted)]"
                >
                  No requests recorded yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
