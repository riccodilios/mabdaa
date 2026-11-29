import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { isClerkConfigured } from "@/lib/env";
import { brand } from "@/lib/brand";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/models", label: "Models" },
  { href: "/admin/providers", label: "Providers" },
  { href: "/admin/routing", label: "Routing" },
  { href: "/admin/usage", label: "Usage" },
  { href: "/admin/keys", label: "Keys" },
  { href: "/admin/system", label: "System" },
  { href: "/admin/settings", label: "Settings" },
];

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const clerkOk = isClerkConfigured();
  const session = clerkOk ? await requireAdmin() : null;

  if (clerkOk && !session) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-[var(--mabdaa-text-muted)]">
          Admin access required.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-r border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)] p-4">
        <Link
          href="/admin"
          className="text-sm font-semibold"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {brand.name} Admin
        </Link>
        <nav className="mt-6 space-y-1">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="block rounded-lg px-2 py-1.5 text-sm text-[var(--mabdaa-text-muted)] hover:bg-[var(--mabdaa-bg-muted)] hover:text-[var(--mabdaa-text)]"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/app"
          className="mt-8 block text-xs text-[var(--mabdaa-accent)]"
        >
          ← Back to app
        </Link>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
