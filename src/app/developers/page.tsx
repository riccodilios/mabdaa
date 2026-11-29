import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { Button } from "@/components/ui/button";
import { brand } from "@/lib/brand";

export default function DevelopersPage() {
  return (
    <MarketingShell
      title="Mabdaa API"
      description="One OpenAI-compatible surface. Your applications talk to Mabdaa — never directly to OmniRoute, FreeLLMAPI, or upstream free-tier providers."
    >
      <div className="space-y-10">
        <pre className="overflow-x-auto rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-4 text-sm">
{`import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.MABDAA_API_KEY,
  baseURL: "${brand.apiDomain}",
});

const response = await client.chat.completions.create({
  model: "mabdaa/auto",
  messages: [{ role: "user", content: "Hello from Mabdaa" }],
});

console.log(response.choices[0].message.content);`}
        </pre>

        <div>
          <h2 className="text-lg font-medium">Endpoints</h2>
          <ul className="mt-3 space-y-2 font-mono text-sm text-[var(--mabdaa-text-muted)]">
            <li>POST /v1/chat/completions</li>
            <li>GET /v1/models</li>
            <li>GET /v1/usage</li>
            <li>GET /v1/account</li>
          </ul>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/docs">Read API docs</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/app/developers/keys">Manage API keys</Link>
          </Button>
        </div>
      </div>
    </MarketingShell>
  );
}
