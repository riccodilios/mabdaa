import { requireAdmin } from "@/lib/auth/session";
import {
  validateStartupConfig,
  isClerkConfigured,
  isDatabaseConfigured,
  getConfiguredBackends,
} from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AdminSystemPage() {
  await requireAdmin();
  const config = validateStartupConfig();
  const backends = getConfiguredBackends();

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        System
      </h1>
      <ul className="mt-6 space-y-2 text-sm">
        <li>Clerk: {isClerkConfigured() ? "configured" : "missing"}</li>
        <li>Database: {isDatabaseConfigured() ? "configured" : "missing"}</li>
        <li>Groq: {backends.groq ? "configured" : "missing"}</li>
        <li>OmniRoute (dev): {backends.omniroute ? "configured" : "missing"}</li>
        <li>FreeLLMAPI (dev): {backends.freellmapi ? "configured" : "missing"}</li>
        <li>Test adapter (dev): {backends.test ? "enabled" : "disabled"}</li>
      </ul>
      {config.warnings.length ? (
        <div className="mt-6">
          <h2 className="font-medium">Warnings</h2>
          <ul className="mt-2 list-disc pl-5 text-sm text-[var(--mabdaa-text-muted)]">
            {config.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-6 text-sm">
        Health endpoint: <code>/api/health</code>
      </p>
    </div>
  );
}
