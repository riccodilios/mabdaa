import { requireAdmin } from "@/lib/auth/session";
import { getAdapters, getCircuitSnapshot } from "@/lib/gateway";

export const dynamic = "force-dynamic";

export default async function AdminRoutingPage() {
  await requireAdmin();
  const adapters = getAdapters();
  const circuits = getCircuitSnapshot();

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        Routing
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Default priority: OmniRoute → FreeLLMAPI → Test (dev). Fallback never
        silently substitutes a different model.
      </p>
      <ol className="mt-6 list-decimal space-y-2 pl-5 text-sm">
        {adapters.map((a, i) => (
          <li key={a.type}>
            Priority {i + 1}: {a.name} ({a.type})
          </li>
        ))}
      </ol>
      <h2 className="mt-8 text-lg font-medium">Circuit breakers</h2>
      <pre className="mt-3 overflow-x-auto rounded-lg border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-3 text-xs">
        {JSON.stringify(circuits, null, 2)}
      </pre>
    </div>
  );
}
