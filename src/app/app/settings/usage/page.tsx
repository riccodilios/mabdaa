import { requireSession } from "@/lib/auth/session";
import { aggregateUsage, getUserQuotaSummary } from "@/lib/gateway";
import { formatTokens } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SettingsUsagePage() {
  const session = await requireSession();
  const userId = session?.user?.id;

  const [quota, summary] = userId
    ? await Promise.all([
        getUserQuotaSummary(userId),
        aggregateUsage(userId),
      ])
    : [null, null];

  return (
    <div className="p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Usage</h2>
      <p className="mt-1 text-sm text-[var(--mabdaa-text-muted)]">
        Activity stats only — Mabdaa does not meter or bill you. Upstream
        provider capacity can still vary.
      </p>

      {!userId ? (
        <p className="mt-8 text-sm text-[var(--mabdaa-text-muted)]">
          Sign in with a configured database to view usage.
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Stat
            label="Total tokens"
            value={formatTokens(summary?.totalTokens ?? 0)}
          />
          <Stat label="Requests" value={String(summary?.requests ?? 0)} />
          <Stat
            label="Tokens today"
            value={formatTokens(quota?.dailyTokensUsed ?? 0)}
          />
          <Stat
            label="Tokens this month"
            value={formatTokens(quota?.monthlyTokensUsed ?? 0)}
          />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-4">
      <p className="text-xs text-[var(--mabdaa-text-muted)]">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
