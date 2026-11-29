import { MarketingShell } from "@/components/marketing/marketing-shell";
import { listEnabledModels } from "@/lib/gateway";

export const dynamic = "force-dynamic";

export default async function ModelsPage() {
  let models: Awaited<ReturnType<typeof listEnabledModels>> = [];
  let error: string | null = null;
  try {
    models = await listEnabledModels();
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load models";
  }

  return (
    <MarketingShell
      title="Models"
      description="Live catalogue from configured AFAQ routing backends. Models appear here only when a backend reports them as available."
    >
      {error ? (
        <p className="text-sm text-[var(--afaq-danger)]">{error}</p>
      ) : null}
      {models.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-[var(--afaq-border)] p-8 text-sm text-[var(--afaq-text-muted)]">
          No models available yet. Configure OmniRoute and/or FreeLLMAPI in
          environment variables, or enable the test adapter for local
          development. See docs/ENVIRONMENT.md.
        </div>
      ) : (
        <ul className="divide-y divide-[var(--afaq-border-subtle)] border border-[var(--afaq-border)] rounded-[12px]">
          {models.map((m) => (
            <li
              key={m.canonicalId}
              className="flex flex-col gap-1 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-medium">{m.displayName}</p>
                <p className="font-mono text-xs text-[var(--afaq-text-muted)]">
                  {m.canonicalId}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-[var(--afaq-text-muted)]">
                <span>{m.provider}</span>
                <span>·</span>
                <span>{m.routingBackend}</span>
                {m.contextLimit ? (
                  <>
                    <span>·</span>
                    <span>{m.contextLimit.toLocaleString()} ctx</span>
                  </>
                ) : null}
                <span className="rounded bg-[var(--afaq-bg-muted)] px-2 py-0.5">
                  {m.tier}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </MarketingShell>
  );
}
