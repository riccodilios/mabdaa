import { listEnabledModels } from "@/lib/gateway";

export const dynamic = "force-dynamic";

export default async function AppModelsPage() {
  const models = await listEnabledModels();

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Model explorer
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Models currently available from your configured backends.
      </p>
      <ul className="mt-8 space-y-3">
        {models.map((m) => (
          <li
            key={m.canonicalId}
            className="rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-4"
          >
            <p className="font-medium">{m.displayName}</p>
            <p className="font-mono text-xs text-[var(--mabdaa-text-muted)]">
              {m.canonicalId}
            </p>
            <p className="mt-2 text-xs text-[var(--mabdaa-text-muted)]">
              {m.provider} · {m.routingBackend} · {m.tier}
              {m.capabilities.vision ? " · vision" : ""}
              {m.capabilities.toolCalling ? " · tools" : ""}
            </p>
          </li>
        ))}
        {models.length === 0 ? (
          <li className="text-sm text-[var(--mabdaa-text-muted)]">
            No models. Configure OMNIROUTE_* / FREELLMAPI_* or enable
            GATEWAY_ENABLE_TEST_ADAPTER.
          </li>
        ) : null}
      </ul>
    </div>
  );
}
