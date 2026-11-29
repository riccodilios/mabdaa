import { MarketingShell } from "@/components/marketing/marketing-shell";

export default function TermsPage() {
  return (
    <MarketingShell
      title="Terms of service"
      description="Baseline terms for Mabdaa deployments."
    >
      <div className="max-w-2xl space-y-4 text-sm text-[var(--mabdaa-text-muted)]">
        <p>
          Mabdaa provides software to route requests through operator-configured
          inference backends. Operators are responsible for complying with the
          terms of each upstream free-tier provider and with FreeLLMAPI /
          OmniRoute licensing and disclaimers.
        </p>
        <p>
          FreeLLMAPI’s project disclaimer states it is for personal
          experimentation and learning, not a production redistribution substrate.
          Verify provider ToS before enabling shared inference for public
          customers.
        </p>
        <p>
          Quotas and rate limits are enforced to protect shared capacity. Abuse,
          credential stuffing, and attempts to bypass accounting may result in
          suspension.
        </p>
        <p>
          Replace this document with counsel-reviewed terms before commercial
          launch.
        </p>
      </div>
    </MarketingShell>
  );
}
