import { MarketingShell } from "@/components/marketing/marketing-shell";
import { brand } from "@/lib/brand";

export default function AboutPage() {
  return (
    <MarketingShell
      title={`About ${brand.name}`}
      description={`${brand.arabicName} means Principle.`}
    >
      <div className="max-w-2xl space-y-4 text-[var(--mabdaa-text-muted)]">
        <p>
          {brand.description}
        </p>
        <p>
          Mabdaa combines the accessibility of a modern chat workspace with the
          flexibility of multi-backend routing and a public developer API —
          without exposing upstream free-tier credentials to customers.
        </p>
        <p>
          Branding, domain, and design tokens are centralized in{" "}
          <code className="text-[var(--mabdaa-text)]">src/lib/brand.ts</code> so
          the product identity can evolve without scattered renames.
        </p>
      </div>
    </MarketingShell>
  );
}
