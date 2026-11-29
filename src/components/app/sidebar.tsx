"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FolderKanban,
  KeyRound,
  MessageSquarePlus,
  Settings,
  Sparkles,
  Shield,
} from "lucide-react";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/app/chat", label: "New chat", icon: MessageSquarePlus },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/models", label: "Models", icon: Sparkles },
  { href: "/app/usage", label: "Usage", icon: BarChart3 },
  { href: "/app/developers/keys", label: "API keys", icon: KeyRound },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/admin", label: "Admin", icon: Shield },
];

export function AppSidebar({
  conversations = [],
}: {
  conversations?: Array<{ id: string; title: string }>;
}) {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)]">
      <div className="flex h-14 items-center gap-2 border-b border-[var(--mabdaa-border-subtle)] px-4">
        <Link href="/app" className="flex items-baseline gap-2">
          <span
            className="text-lg font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {brand.name}
          </span>
          <span
            className="text-sm text-[var(--mabdaa-text-muted)]"
            lang="ar"
            dir="rtl"
            style={{ fontFamily: "var(--font-arabic)" }}
          >
            {brand.arabicName}
          </span>
        </Link>
      </div>

      <nav className="space-y-0.5 p-2">
        {nav.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]"
                  : "text-[var(--mabdaa-text-muted)] hover:bg-[var(--mabdaa-bg-muted)] hover:text-[var(--mabdaa-text)]",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-2 flex-1 overflow-y-auto border-t border-[var(--mabdaa-border-subtle)] p-2">
        <p className="px-2 py-1 text-xs font-medium uppercase tracking-wide text-[var(--mabdaa-text-muted)]">
          Recent
        </p>
        {conversations.length === 0 ? (
          <p className="px-2 py-2 text-xs text-[var(--mabdaa-text-muted)]">
            No conversations yet
          </p>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/app/chat/${c.id}`}
                  className={cn(
                    "block truncate rounded-lg px-3 py-2 text-sm text-[var(--mabdaa-text-muted)] hover:bg-[var(--mabdaa-bg-muted)] hover:text-[var(--mabdaa-text)]",
                    pathname === `/app/chat/${c.id}` &&
                      "bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]",
                  )}
                >
                  {c.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
