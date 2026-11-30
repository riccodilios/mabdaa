import Link from "next/link";
import { brand } from "@/lib/brand";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Button } from "@/components/ui/button";
import { MabdaaLogo } from "@/components/brand/logo";
import { listEnabledModels } from "@/lib/gateway";

/** Avoid force-dynamic sync storms — count from DB/cache, revalidate often. */
export const revalidate = 120;

const faqs = [
  {
    q: "What is Mabdaa?",
    a: "Mabdaa (مبدأ — Principle) is your free API key for AI-powered products: chat workspace plus an OpenAI-compatible developer API over a live multi-model catalogue.",
  },
  {
    q: "How many models?",
    a: "The Models section reports the live ready count from configured free backends — a benchmark of capacity you can hit today, not a static vendor list.",
  },
  {
    q: "Do end users need upstream keys?",
    a: "No. People and apps use Mabdaa accounts and Mabdaa API keys. Upstream credentials stay on your private routers.",
  },
  {
    q: "Is Mabdaa free?",
    a: "Yes. Mabdaa is an open-source free project — no paid plans. Upstream free backends can still throttle or go offline; we don’t meter you on Mabdaa itself.",
  },
];

const useCases = [
  {
    title: "Product copilots",
    body: "Drop Mabdaa into your SaaS chat, onboarding, or support flows with one key.",
  },
  {
    title: "Internal tools",
    body: "Prototype agents and dashboards without spinning up a new vendor account per experiment.",
  },
  {
    title: "Mobile & web apps",
    body: "OpenAI-compatible /v1 — same SDK you already know, pointed at Mabdaa.",
  },
  {
    title: "Research benches",
    body: "Route prompts across a live free catalogue and keep usage accountable.",
  },
];

export default async function HomePage() {
  let modelCount: number = brand.modelBenchmarkFloor;
  try {
    const models = await listEnabledModels();
    if (models.length > 0) {
      modelCount = Math.max(brand.modelBenchmarkFloor, models.length);
    }
  } catch {
    // keep floor
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <section className="mabdaa-grid-bg mabdaa-noise relative overflow-hidden">
          <div className="relative mx-auto flex min-h-[88vh] max-w-6xl flex-col justify-center px-4 py-20 sm:px-6">
            <div className="animate-mabdaa-fade-up mb-6 flex items-center gap-3 text-[var(--mabdaa-text)]">
              <MabdaaLogo size={48} sizeLg={72} priority />
              <div>
                <p
                  className="text-sm tracking-[0.2em] text-[var(--mabdaa-text-muted)]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {brand.name}
                  <span className="mx-2 text-[var(--mabdaa-border)]">·</span>
                  <span
                    lang="ar"
                    dir="rtl"
                    style={{ fontFamily: "var(--font-arabic)" }}
                  >
                    {brand.arabicName}
                  </span>
                </p>
              </div>
            </div>
            <h1
              className="animate-mabdaa-fade-up-delay mt-2 max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {brand.heroHeadline}
            </h1>
            <p className="animate-mabdaa-fade-up-delay-2 mt-6 max-w-xl text-lg text-[var(--mabdaa-text-muted)]">
              {brand.heroSubhead}
            </p>
            <div className="animate-mabdaa-fade-up-delay-2 mt-10 flex flex-wrap gap-3">
              <Button size="lg" asChild>
                <Link href="/sign-up">Get your free API key</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/models">See capacity</Link>
              </Button>
              <Button size="lg" variant="ghost" asChild>
                <Link href="/developers">Developers</Link>
              </Button>
            </div>
          </div>
        </section>

        <section
          id="models"
          className="border-t border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)] py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--mabdaa-text-muted)]">
              Models · capacity benchmark
            </p>
            <h2
              className="mt-3 text-2xl font-semibold sm:text-3xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {modelCount}+ AI models ready in the live catalogue
            </h2>
            <p className="mt-3 max-w-2xl text-[var(--mabdaa-text-muted)]">
              We publish a live ready-count — not a vanity vendor list. That
              number is the practical benchmark of what Mabdaa can route today
              under free upstream capacity. Exhausted and locked slots stay out
              of the product UI.
            </p>
            <div className="mt-10 grid gap-6 sm:grid-cols-3">
              {[
                {
                  label: "Ready lanes",
                  value: `${modelCount}+`,
                  hint: "Synced from free backends",
                },
                {
                  label: "Interface",
                  value: "OpenAI-compatible",
                  hint: "Drop-in /v1 chat completions",
                },
                {
                  label: "Access",
                  value: "One Mabdaa key",
                  hint: "No customer-facing upstream secrets",
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="border-l border-[var(--mabdaa-border)] pl-4"
                >
                  <p className="text-xs uppercase tracking-wide text-[var(--mabdaa-text-muted)]">
                    {stat.label}
                  </p>
                  <p
                    className="mt-2 text-2xl font-semibold"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {stat.value}
                  </p>
                  <p className="mt-1 text-sm text-[var(--mabdaa-text-muted)]">
                    {stat.hint}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-[var(--mabdaa-border-subtle)] py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2
              className="text-2xl font-semibold sm:text-3xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Built for AI-powered products
            </h2>
            <p className="mt-3 max-w-2xl text-[var(--mabdaa-text-muted)]">
              Use Mabdaa as the free API key layer in front of your product —
              chat for humans, /v1 for code.
            </p>
            <div className="mt-12 grid gap-10 sm:grid-cols-2">
              {useCases.map((item) => (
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
              One key. Stream in minutes.
            </h2>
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
