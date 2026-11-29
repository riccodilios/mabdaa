import { requireSession } from "@/lib/auth/session";
import { aggregateUsage, getUserQuotaSummary } from "@/lib/gateway";
import { formatTokens } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function UsagePage() {
  const session = await requireSession();
  const userId = session?.user?.id;

  const [quota, summary] = userId
    ? await Promise.all([
        getUserQuotaSummary(userId),
        aggregateUsage(userId),
      ])
    : [null, null];

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Usage
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Chat and API traffic share the same quota accounting.
      </p>

      {!userId ? (
        <p className="mt-8 text-sm text-[var(--mabdaa-text-muted)]">
          Sign in with a configured database to view usage.
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Stat
            label="Total tokens (recorded)"
            value={formatTokens(summary?.totalTokens ?? 0)}
          />
          <Stat label="Requests" value={String(summary?.requests ?? 0)} />
          <Stat
            label="Daily tokens"
            value={`${formatTokens(quota?.dailyTokensUsed ?? 0)} / ${formatTokens(quota?.dailyTokenLimit ?? 0)}`}
          />
          <Stat
            label="Monthly tokens"
            value={`${formatTokens(quota?.monthlyTokensUsed ?? 0)} / ${formatTokens(quota?.monthlyTokenLimit ?? 0)}`}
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
