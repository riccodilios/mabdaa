import { MarketingShell } from "@/components/marketing/marketing-shell";
import { brand } from "@/lib/brand";

export default function DocsPage() {
  return (
    <MarketingShell
      title="Documentation"
      description="Quick reference for the public AFAQ API. Full engineering docs live in the repository under /docs."
    >
      <article className="prose-afaq max-w-3xl space-y-8 text-sm">
        <section>
          <h2 className="text-lg font-medium">Authentication</h2>
          <p className="mt-2 text-[var(--afaq-text-muted)]">
            Send <code>Authorization: Bearer afaq_...</code> with an AFAQ API
            key created in the developer dashboard. Keys are hashed at rest;
            plaintext is shown only once at creation.
          </p>
        </section>
        <section>
          <h2 className="text-lg font-medium">Base URL</h2>
          <p className="mt-2 font-mono text-[var(--afaq-text-muted)]">
            {brand.apiDomain}
          </p>
        </section>
        <section>
          <h2 className="text-lg font-medium">Chat completions</h2>
          <pre className="mt-2 overflow-x-auto rounded-[10px] border border-[var(--afaq-border)] bg-[var(--afaq-bg-elevated)] p-3 text-xs">
{`curl ${brand.apiDomain}/chat/completions \\
  -H "Authorization: Bearer $AFAQ_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"afaq/auto","messages":[{"role":"user","content":"Hi"}]}'`}
          </pre>
        </section>
        <section>
          <h2 className="text-lg font-medium">Repository docs</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--afaq-text-muted)]">
            <li>docs/ARCHITECTURE.md</li>
            <li>docs/API.md</li>
            <li>docs/ROUTING.md</li>
            <li>docs/ENVIRONMENT.md</li>
            <li>docs/SECURITY.md</li>
          </ul>
        </section>
      </article>
    </MarketingShell>
  );
}
