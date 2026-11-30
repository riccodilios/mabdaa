"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type ModelOption = {
  canonicalId: string;
  displayName: string;
  provider: string;
  routingBackend: string;
  tier: string;
  capabilities?: Record<string, boolean>;
  contextLimit?: number | null;
};

function pickFastDefault(models: ModelOption[]): ModelOption | undefined {
  const free = models.filter((m) => m.routingBackend === "freellmapi");
  const pool = free.length > 0 ? free : models;
  const rank = (m: ModelOption) => {
    const id = `${m.canonicalId} ${m.displayName}`.toLowerCase();
    if (id.includes("auto:fast") || id.includes("auto-fast")) return 0;
    if (id.includes("free-router")) return 1;
    if (/\bfast\b|lightning|flash|nano|haiku/.test(id)) return 2;
    if (id.endsWith("/auto") || id.includes("/freellmapi/auto")) return 3;
    return 10;
  };
  return [...pool].sort((a, b) => rank(a) - rank(b))[0];
}

export function ModelSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/models");
        const data = await res.json();
        if (!cancelled) setModels(data.models ?? []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return models;
    return models.filter(
      (m) =>
        m.displayName.toLowerCase().includes(query) ||
        m.canonicalId.toLowerCase().includes(query) ||
        m.provider.toLowerCase().includes(query),
    );
  }, [models, q]);

  const selected =
    models.find((m) => m.canonicalId === value) ??
    (value
      ? {
          canonicalId: value,
          displayName: value,
          provider: "",
          routingBackend: "",
          tier: "",
        }
      : null);

  useEffect(() => {
    if (loading || models.length === 0) return;

    const preferred = pickFastDefault(models);
    if (!preferred) return;

    const current = models.find((m) => m.canonicalId === value);
    const stuckOnBrokenOmniAuto =
      !!current &&
      current.routingBackend === "omniroute" &&
      (/^auto([/:].*)?$/i.test(current.displayName) ||
        current.canonicalId.includes("/omniroute/auto"));

    if (!value || !current || stuckOnBrokenOmniAuto) {
      if (preferred.canonicalId !== value) onChange(preferred.canonicalId);
    }
  }, [models, value, loading, onChange]);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setQ("");
  };

  const panel =
    open && mounted
      ? createPortal(
          <div className="fixed inset-0 z-[80] md:flex md:items-end md:justify-start md:p-4 lg:items-center lg:justify-center">
            <button
              type="button"
              className="absolute inset-0 bg-black/55"
              aria-label="Close model picker"
              onClick={() => setOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Select model"
              className={cn(
                "absolute inset-x-0 bottom-0 flex max-h-[min(72dvh,560px)] flex-col rounded-t-2xl border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] shadow-2xl",
                "md:relative md:inset-auto md:mb-[max(5.5rem,env(safe-area-inset-bottom))] md:ml-4 md:w-[min(360px,92vw)] md:max-h-[min(70vh,480px)] md:rounded-2xl",
              )}
              style={{
                paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
              }}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--mabdaa-border-subtle)] px-3 py-2.5">
                <p className="text-sm font-medium">Models</p>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-9 w-9"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="relative px-3 pt-2">
                <Search className="pointer-events-none absolute left-5 top-[0.85rem] h-4 w-4 text-[var(--mabdaa-text-muted)]" />
                <Input
                  className="pl-8"
                  placeholder="Search models"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  autoFocus
                />
              </div>
              <ul className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 [-webkit-overflow-scrolling:touch]">
                {filtered.length === 0 ? (
                  <li className="px-2 py-6 text-center text-xs text-[var(--mabdaa-text-muted)]">
                    No ready models right now.
                  </li>
                ) : (
                  filtered.map((m) => (
                    <li key={m.canonicalId}>
                      <button
                        type="button"
                        className={cn(
                          "flex w-full flex-col rounded-xl px-3 py-2.5 text-left hover:bg-[var(--mabdaa-bg-muted)]",
                          m.canonicalId === value && "bg-[var(--mabdaa-bg-muted)]",
                        )}
                        onClick={() => pick(m.canonicalId)}
                      >
                        <span className="text-sm font-medium">
                          {m.displayName}
                        </span>
                        <span className="text-xs text-[var(--mabdaa-text-muted)]">
                          {m.routingBackend}
                          {m.contextLimit
                            ? ` · ${m.contextLimit.toLocaleString()} ctx`
                            : ""}
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative min-w-0">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        className="max-w-[min(240px,55vw)] justify-between gap-2 rounded-full"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="truncate">
          {loading ? "Loading…" : (selected?.displayName ?? "Select model")}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </Button>
      {panel}
    </div>
  );
}
