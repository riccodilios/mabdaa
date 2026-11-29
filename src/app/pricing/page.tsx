import { MarketingShell } from "@/components/marketing/marketing-shell";

const plans = [
  {
    name: "Free",
    points: [
      "Basic chat access",
      "Conservative daily & monthly token limits",
      "Selected free-tier models when available",
      "No payment required",
    ],
  },
  {
    name: "Pro",
    points: [
      "Higher quotas",
      "Broader model access",
      "Higher request rate limits",
      "Priority within shared capacity",
    ],
  },
  {
    name: "Developer",
    points: [
      "Mabdaa API keys",
      "Usage & request logs",
      "OpenAI-compatible /v1 API",
      "Developer dashboard",
    ],
  },
  {
    name: "Enterprise",
    points: [
      "Custom limits & agreements",
      "Admin controls",
      "Optional dedicated routing",
      "Security & compliance reviews",
    ],
  },
];

export default function PricingPage() {
  return (
    <MarketingShell
      title="Pricing"
      description="Plan definitions drive quotas in the database. Payment providers are optional and not required for local or early deployments. Nothing is described as unlimited unless policy enforces it."
    >
      <div className="grid gap-6 md:grid-cols-2">
        {plans.map((p) => (
          <div
            key={p.name}
            className="rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-6"
          >
            <h2
              className="text-xl font-semibold"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {p.name}
            </h2>
            <ul className="mt-4 space-y-2 text-sm text-[var(--mabdaa-text-muted)]">
              {p.points.map((pt) => (
                <li key={pt}>— {pt}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </MarketingShell>
  );
}
