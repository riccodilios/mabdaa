import { requireAdmin } from "@/lib/auth/session";
import { brand } from "@/lib/brand";

export default async function AdminSettingsPage() {
  await requireAdmin();

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        Admin settings
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Brand and domain are configured in code and environment — not editable
        here to avoid accidental production changes without review.
      </p>
      <ul className="mt-6 space-y-2 text-sm">
        <li>Name: {brand.name}</li>
        <li>Arabic: {brand.arabicName}</li>
        <li>Domain: {brand.domain}</li>
        <li>API: {brand.apiDomain}</li>
      </ul>
    </div>
  );
}
