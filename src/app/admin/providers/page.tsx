import { requireAdmin } from "@/lib/auth/session";
import { getAdapters } from "@/lib/gateway";
import { getConfiguredBackends } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AdminProvidersPage() {
  await requireAdmin();
  const configured = getConfiguredBackends();
  const adapters = getAdapters();
  const health = await Promise.all(
    adapters.map(async (a) => ({
      type: a.type,
      name: a.name,
      ...(await a.healthCheck()),
    })),
  );

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        Providers
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Configuration status only — credential values are never shown.
      </p>
      <ul className="mt-6 space-y-3 text-sm">
        <li>Groq (production): {configured.groq ? "yes" : "no"}</li>
        <li>OmniRoute (dev only): {configured.omniroute ? "yes" : "no"}</li>
        <li>FreeLLMAPI (dev only): {configured.freellmapi ? "yes" : "no"}</li>
        <li>Test adapter (dev only): {configured.test ? "yes" : "no"}</li>
      </ul>
      <h2 className="mt-8 text-lg font-medium">Live adapter health</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {health.map((h) => (
          <li key={h.type}>
            {h.name}: {h.healthy ? "healthy" : "unhealthy"}
            {h.message ? ` — ${h.message}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
