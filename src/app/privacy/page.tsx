import { MarketingShell } from "@/components/marketing/marketing-shell";

export default function PrivacyPage() {
  return (
    <MarketingShell
      title="Privacy"
      description="How Mabdaa handles account and usage data."
    >
      <div className="max-w-2xl space-y-4 text-sm text-[var(--mabdaa-text-muted)]">
        <p>
          Account identity is managed via Clerk. Conversation content, usage
          records, and API key metadata are stored in your configured PostgreSQL
          database.
        </p>
        <p>
          API keys are stored as cryptographic hashes. Full key secrets are never
          logged. Upstream provider credentials for OmniRoute and FreeLLMAPI
          remain server-side environment secrets.
        </p>
        <p>
          Inference prompts may be forwarded to configured routing backends to
          generate responses. Do not submit secrets you cannot afford to expose
          to those backends.
        </p>
        <p>
          This policy text is a baseline for the open-source deployment. Replace
          it with counsel-reviewed terms before production public launch.
        </p>
      </div>
    </MarketingShell>
  );
}
