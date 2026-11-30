"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  FolderKanban,
  Ghost,
  KeyRound,
  Menu,
  MessageSquarePlus,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { brand } from "@/lib/brand";
import { MabdaaLogo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const nav = [
  { href: "/app/chat", label: "New chat", icon: MessageSquarePlus },
  {
    href: "/app/chat?temp=1",
    label: "Temporary chat",
    icon: Ghost,
    match: (pathname: string, search: string) =>
      pathname === "/app/chat" && search.includes("temp=1"),
  },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/usage", label: "Usage", icon: BarChart3 },
  { href: "/app/developers/keys", label: "API keys", icon: KeyRound },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

function SidebarBody({
  conversations,
  onNavigate,
  onDeleted,
}: {
  conversations: Array<{ id: string; title: string }>;
  onNavigate?: () => void;
  onDeleted?: (id: string) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setSearch(typeof window !== "undefined" ? window.location.search : "");
  }, [pathname]);

  const deleteConversation = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      onDeleted?.(id);
      if (pathname === `/app/chat/${id}`) {
        router.push("/app/chat");
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="flex h-14 items-center gap-2 border-b border-[var(--mabdaa-border-subtle)] px-3">
        <Link
          href="/app/chat"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2"
        >
          <MabdaaLogo size={28} sizeLg={40} />
          <span className="min-w-0">
            <span
              className="block truncate text-base font-semibold leading-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {brand.name}
            </span>
            <span
              className="block truncate text-xs text-[var(--mabdaa-text-muted)]"
              lang="ar"
              dir="rtl"
              style={{ fontFamily: "var(--font-arabic)" }}
            >
              {brand.arabicName}
            </span>
          </span>
        </Link>
      </div>

      <nav className="space-y-0.5 p-2">
        {nav.map((item) => {
          const Icon = item.icon;
          const active = item.match
            ? item.match(pathname, search)
            : item.href === "/app/chat"
              ? pathname === "/app/chat" && !search.includes("temp=1")
              : pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors",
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

      <div className="mt-1 flex-1 overflow-y-auto border-t border-[var(--mabdaa-border-subtle)] p-2">
        <p className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-[var(--mabdaa-text-muted)]">
          Chats
        </p>
        {conversations.length === 0 ? (
          <p className="px-2 py-2 text-xs text-[var(--mabdaa-text-muted)]">
            No conversations yet
          </p>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((c) => (
              <li key={c.id} className="group flex items-center gap-0.5">
                <Link
                  href={`/app/chat/${c.id}`}
                  onClick={onNavigate}
                  className={cn(
                    "min-w-0 flex-1 truncate rounded-xl px-3 py-2 text-sm text-[var(--mabdaa-text-muted)] hover:bg-[var(--mabdaa-bg-muted)] hover:text-[var(--mabdaa-text)]",
                    pathname === `/app/chat/${c.id}` &&
                      "bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]",
                  )}
                >
                  {c.title}
                </Link>
                <button
                  type="button"
                  className="rounded-lg p-2 text-[var(--mabdaa-text-muted)] opacity-100 hover:bg-[var(--mabdaa-bg-muted)] hover:text-[var(--mabdaa-danger)] sm:opacity-0 sm:group-hover:opacity-100"
                  title="Delete conversation"
                  disabled={busyId === c.id}
                  onClick={() => void deleteConversation(c.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export function AppSidebar({
  conversations = [],
}: {
  conversations?: Array<{ id: string; title: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerEntered, setDrawerEntered] = useState(false);
  const [items, setItems] = useState(conversations);

  useEffect(() => {
    setItems(conversations);
  }, [conversations]);

  useEffect(() => {
    const onUpsert = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; title: string }>).detail;
      if (!detail?.id) return;
      setItems((prev) => {
        if (prev.some((c) => c.id === detail.id)) {
          return prev.map((c) =>
            c.id === detail.id ? { ...c, title: detail.title } : c,
          );
        }
        return [{ id: detail.id, title: detail.title }, ...prev];
      });
    };
    window.addEventListener("mabdaa:conversation-upsert", onUpsert);
    return () =>
      window.removeEventListener("mabdaa:conversation-upsert", onUpsert);
  }, []);

  useEffect(() => {
    if (open) {
      setDrawerVisible(true);
      const id = requestAnimationFrame(() => {
        requestAnimationFrame(() => setDrawerEntered(true));
      });
      return () => cancelAnimationFrame(id);
    }
    setDrawerEntered(false);
    const t = window.setTimeout(() => setDrawerVisible(false), 280);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      {/* Full-width top bar on mobile — parent shell is flex-col until md */}
      <header className="flex h-12 w-full shrink-0 items-center gap-1 border-b border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)] px-1 md:hidden">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-10 w-10 shrink-0"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <Link
          href="/app/chat"
          className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden"
        >
          <MabdaaLogo size={22} sizeLg={22} />
          <span
            className="truncate text-sm font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {brand.name}
          </span>
        </Link>
        <div className="flex shrink-0 items-center">
          <Button size="sm" variant="ghost" className="h-10 w-10 px-0" asChild>
            <Link
              href="/app/chat?temp=1"
              aria-label="Temporary chat"
              title="Temporary chat"
            >
              <Ghost className="h-4 w-4" />
            </Link>
          </Button>
          <Button size="sm" variant="ghost" className="h-10 w-10 px-0" asChild>
            <Link href="/app/chat" aria-label="New chat" title="New chat">
              <MessageSquarePlus className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </header>

      <aside className="hidden h-full w-[260px] shrink-0 flex-col border-r border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)] md:flex">
        <SidebarBody
          conversations={items}
          onDeleted={(id) => setItems((prev) => prev.filter((c) => c.id !== id))}
        />
      </aside>

      {drawerVisible ? (
        <div className="fixed inset-0 z-50 md:hidden" aria-modal="true" role="dialog">
          <button
            type="button"
            className={cn(
              "absolute inset-0 bg-black/55 transition-opacity ease-out",
              drawerEntered ? "opacity-100" : "opacity-0",
            )}
            style={{ transitionDuration: "280ms" }}
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <aside
            className={cn(
              "absolute inset-y-0 left-0 flex w-[min(300px,88vw)] flex-col bg-[var(--mabdaa-bg-elevated)] shadow-2xl transition-transform ease-out will-change-transform",
              drawerEntered ? "translate-x-0" : "-translate-x-full",
            )}
            style={{ transitionDuration: "280ms" }}
          >
            <div className="absolute right-2 top-2 z-10">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setOpen(false)}
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <SidebarBody
              conversations={items}
              onNavigate={() => setOpen(false)}
              onDeleted={(id) =>
                setItems((prev) => prev.filter((c) => c.id !== id))
              }
            />
          </aside>
        </div>
      ) : null}
    </>
  );
}
