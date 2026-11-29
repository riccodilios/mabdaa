import { headers } from "next/headers";

export const dynamic = "force-dynamic";

async function loadOverview() {
  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const cookie = h.get("cookie") ?? "";
  try {
    const res = await fetch(`${proto}://${host}/api/admin/overview`, {
      headers: { cookie },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export default async function AdminOverviewPage() {
  const data = await loadOverview();

  return (
    <div>
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Administration
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Operational view of users, models, routing health, and usage. Secrets
        are never displayed.
      </p>

      {!data ? (
        <p className="mt-8 text-sm text-[var(--mabdaa-text-muted)]">
          Unable to load overview. Ensure you are signed in as admin and the
          database is configured.
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <Card label="Users" value={String(data.users)} />
          <Card label="Models" value={String(data.models)} />
          <Card
            label="Tokens recorded"
            value={String(data.usage?.tokens ?? 0)}
          />
          <div className="sm:col-span-3 rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-4">
            <h2 className="text-sm font-medium">Backend health</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {(data.backends ?? []).map(
                (b: {
                  type: string;
                  name: string;
                  healthy: boolean;
                  latencyMs?: number;
                  message?: string;
                }) => (
                  <li key={b.type} className="flex justify-between">
                    <span>
                      {b.name}{" "}
                      <span className="text-[var(--mabdaa-text-muted)]">
                        ({b.type})
                      </span>
                    </span>
                    <span
                      className={
                        b.healthy
                          ? "text-[var(--mabdaa-success)]"
                          : "text-[var(--mabdaa-danger)]"
                      }
                    >
                      {b.healthy ? "healthy" : "unhealthy"}
                      {b.latencyMs != null ? ` · ${b.latencyMs}ms` : ""}
                    </span>
                  </li>
                ),
              )}
              {(data.backends ?? []).length === 0 ? (
                <li className="text-[var(--mabdaa-text-muted)]">
                  No adapters configured.
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-4">
      <p className="text-xs text-[var(--mabdaa-text-muted)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
