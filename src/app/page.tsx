import Link from "next/link";
import { brand } from "@/lib/brand";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Button } from "@/components/ui/button";

const faqs = [
  {
    q: "What is Mabdaa?",
    a: "Mabdaa (مبدأ — Principle) is a unified AI platform: a chat workspace, multi-model routing across free inference backends you configure, and an OpenAI-compatible developer API.",
  },
  {
    q: "Which models can I use?",
    a: "Only models discovered from your configured routing backends (OmniRoute, FreeLLMAPI, and enabled adapters). The catalogue is live — not a hardcoded marketing list.",
  },
  {
    q: "Do I need separate provider keys?",
    a: "End users and developers use Mabdaa accounts and Mabdaa API keys. Upstream provider credentials stay on your private routing backends.",
  },
  {
    q: "Is inference unlimited?",
    a: "No. Usage is quota-governed. Free-tier upstream capacity is finite and subject to each provider’s terms.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        {/* Hero — brand first, one composition */}
        <section className="mabdaa-grid-bg mabdaa-noise relative overflow-hidden">
          <div className="relative mx-auto flex min-h-[88vh] max-w-6xl flex-col justify-center px-4 py-20 sm:px-6">
            <p
              className="animate-mabdaa-fade-up text-sm tracking-[0.2em] text-[var(--mabdaa-text-muted)]"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {brand.name}
              <span className="mx-2 text-[var(--mabdaa-border)]">·</span>
              <span lang="ar" dir="rtl" style={{ fontFamily: "var(--font-arabic)" }}>
                {brand.arabicName}
              </span>
            </p>
            <h1
              className="animate-mabdaa-fade-up-delay mt-4 max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl md:text-6xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {brand.heroHeadline}
            </h1>
            <p className="animate-mabdaa-fade-up-delay-2 mt-6 max-w-xl text-lg text-[var(--mabdaa-text-muted)]">
              {brand.heroSubhead}
            </p>
            <div className="animate-mabdaa-fade-up-delay-2 mt-10 flex flex-wrap gap-3">
              <Button size="lg" asChild>
                <Link href="/sign-up">Start exploring</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/models">Explore models</Link>
              </Button>
              <Button size="lg" variant="ghost" asChild>
                <Link href="/developers">Build with Mabdaa API</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="border-t border-[var(--mabdaa-border-subtle)] py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2
              className="text-2xl font-semibold sm:text-3xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Three products. One platform.
            </h2>
            <p className="mt-3 max-w-2xl text-[var(--mabdaa-text-muted)]">
              Chat for people. API for builders. Engine for routing across the
              free inference backends you operate.
            </p>
            <div className="mt-12 grid gap-10 md:grid-cols-3">
              {[
                {
                  title: "Mabdaa Chat",
                  body: "Persistent conversations, model switching, streaming, and projects — in a workspace built for clarity.",
                },
                {
                  title: "Mabdaa API",
                  body: "OpenAI-compatible /v1 endpoints. One Mabdaa key. No customer-facing upstream credentials.",
                },
                {
                  title: "Mabdaa Engine",
                  body: "Gateway with OmniRoute and FreeLLMAPI adapters, health checks, quotas, and usage accounting.",
                },
              ].map((item) => (
                <div key={item.title}>
                  <h3
                    className="text-lg font-medium"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--mabdaa-text-muted)]">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)] py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2
              className="text-2xl font-semibold"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Intelligent routing — not a single vendor lock-in
            </h2>
            <p className="mt-3 max-w-2xl text-[var(--mabdaa-text-muted)]">
              Requests hit the Mabdaa gateway first. The gateway authenticates,
              enforces quotas, selects a configured backend that actually serves
              the requested model, then streams the response. No silent model
              substitution.
            </p>
            <pre className="mt-8 overflow-x-auto rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg)] p-4 text-xs leading-relaxed text-[var(--mabdaa-text-muted)] sm:text-sm">
{`import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.MABDAA_API_KEY,
  baseURL: "${brand.apiDomain}",
});

const response = await client.chat.completions.create({
  model: "mabdaa/auto",
  messages: [{ role: "user", content: "Hello from Mabdaa" }],
});`}
            </pre>
          </div>
        </section>

        <section className="border-t border-[var(--mabdaa-border-subtle)] py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2
              className="text-2xl font-semibold"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Plans that match how you work
            </h2>
            <p className="mt-3 text-[var(--mabdaa-text-muted)]">
              Quota infrastructure is built in. Billing providers are optional
              and modular — nothing is marked unlimited unless policy enforces it.
            </p>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {["Free", "Pro", "Developer", "Enterprise"].map((plan) => (
                <div
                  key={plan}
                  className="rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-5"
                >
                  <h3 className="font-medium">{plan}</h3>
                  <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
                    {plan === "Free" && "Basic chat access with conservative limits."}
                    {plan === "Pro" && "Higher quotas and broader model access."}
                    {plan === "Developer" && "API keys, logs, and developer dashboards."}
                    {plan === "Enterprise" && "Custom limits and admin controls."}
                  </p>
                </div>
              ))}
            </div>
            <Button className="mt-8" variant="outline" asChild>
              <Link href="/pricing">View pricing details</Link>
            </Button>
          </div>
        </section>

        <section className="border-t border-[var(--mabdaa-border-subtle)] py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2
              className="text-2xl font-semibold"
              style={{ fontFamily: "var(--font-display)" }}
            >
              FAQ
            </h2>
            <dl className="mt-8 space-y-6">
              {faqs.map((f) => (
                <div key={f.q}>
                  <dt className="font-medium">{f.q}</dt>
                  <dd className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
                    {f.a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
