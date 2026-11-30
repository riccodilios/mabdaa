"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/app/settings", label: "Account", exact: true },
  { href: "/app/settings/usage", label: "Usage" },
  { href: "/app/settings/keys", label: "API keys" },
];

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap gap-1 border-b border-[var(--mabdaa-border-subtle)] px-4 pt-4 sm:px-6">
      {links.map((link) => {
        const active = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(link.href + "/");
        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]"
                : "text-[var(--mabdaa-text-muted)] hover:bg-[var(--mabdaa-bg-muted)] hover:text-[var(--mabdaa-text)]",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
