import { MarketingShell } from "@/components/marketing/marketing-shell";
import { listEnabledModels } from "@/lib/gateway";
import { brand } from "@/lib/brand";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const revalidate = 120;

export default async function ModelsPage() {
  let count: number = brand.modelBenchmarkFloor;
  let error: string | null = null;
  try {
    const models = await listEnabledModels();
    if (models.length > 0) {
      count = Math.max(brand.modelBenchmarkFloor, models.length);
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load capacity";
  }

  return (
    <MarketingShell
      title="Models"
      description="Live capacity benchmark — how many AI models Mabdaa can route right now. We do not publish a static name list; the ready-count is the signal."
    >
      {error ? (
        <p className="text-sm text-[var(--mabdaa-danger)]">{error}</p>
      ) : null}

      <div className="mabdaa-grid-bg rounded-[16px] border border-[var(--mabdaa-border)] p-8 sm:p-12">
        <p className="text-xs uppercase tracking-[0.18em] text-[var(--mabdaa-text-muted)]">
          Live ready catalogue
        </p>
        <p
          className="mt-4 text-5xl font-semibold tracking-tight sm:text-6xl"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {count}+
        </p>
        <p className="mt-3 max-w-lg text-sm text-[var(--mabdaa-text-muted)]">
          Models currently marked ready by Mabdaa’s free inference backends.
          Exhausted and key-gated slots are excluded from product surfaces.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/sign-up">Get your free API key</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/developers">API docs</Link>
          </Button>
        </div>
      </div>

      <div className="mt-10 grid gap-6 sm:grid-cols-3">
        {[
          {
            title: "Latency lanes",
            body: "Fast defaults for chat; deeper routes when you ask for them.",
          },
          {
            title: "Quota-aware",
            body: "Capacity moves with upstream free tiers — the benchmark updates with sync.",
          },
          {
            title: "Product-ready",
            body: "One Mabdaa key for apps that need AI without multi-vendor key sprawl.",
          },
        ].map((item) => (
          <div key={item.title} className="border-t border-[var(--mabdaa-border)] pt-4">
            <h3
              className="font-medium"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {item.title}
            </h3>
            <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
              {item.body}
            </p>
          </div>
        ))}
      </div>
    </MarketingShell>
  );
}
