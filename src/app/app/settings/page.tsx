import { requireSession } from "@/lib/auth/session";
import { brand } from "@/lib/brand";

export default async function SettingsPage() {
  const session = await requireSession();

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Settings
      </h1>
      <div className="mt-8 space-y-4 text-sm">
        <Row label="Product" value={brand.name} />
        <Row label="Email" value={session?.user?.email ?? "—"} />
        <Row label="Plan" value={session?.user?.plan ?? "free"} />
        <Row label="Role" value={session?.role ?? "user"} />
        <Row
          label="Status"
          value={session?.user?.status ?? (session ? "active (ephemeral)" : "—")}
        />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-[var(--mabdaa-border-subtle)] py-3">
      <span className="text-[var(--mabdaa-text-muted)]">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
