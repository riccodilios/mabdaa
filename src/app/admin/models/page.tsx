import { listEnabledModels, syncModelsFromBackends } from "@/lib/gateway";
import { requireAdmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminModelsPage() {
  await requireAdmin();
  let models = await listEnabledModels();
  if (models.length === 0) {
    try {
      models = await syncModelsFromBackends();
    } catch {
      /* ignore */
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        Models
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Canonical registry. Enable/disable and mappings are stored in PostgreSQL
        when DATABASE_URL is set.
      </p>
      <ul className="mt-6 space-y-2 text-sm">
        {models.map((m) => (
          <li
            key={m.canonicalId}
            className="rounded-lg border border-[var(--mabdaa-border)] px-3 py-2"
          >
            <span className="font-medium">{m.displayName}</span>
            <span className="ml-2 font-mono text-xs text-[var(--mabdaa-text-muted)]">
              {m.canonicalId}
            </span>
            <span className="ml-2 text-xs text-[var(--mabdaa-text-muted)]">
              → {m.upstreamModelId} via {m.routingBackend}
            </span>
          </li>
        ))}
        {models.length === 0 ? (
          <li className="text-[var(--mabdaa-text-muted)]">No models discovered.</li>
        ) : null}
      </ul>
    </div>
  );
}
