"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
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

  return (
    <div className="relative min-w-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-w-[min(240px,55vw)] justify-between gap-2 rounded-full"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="truncate">
          {loading
            ? "Loading…"
            : selected?.displayName ?? "Select model"}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </Button>
      {open ? (
        <div className="absolute left-0 bottom-full z-50 mb-2 w-[min(320px,92vw)] rounded-2xl border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-2 shadow-xl sm:bottom-auto sm:top-full sm:mb-0 sm:mt-2">
          <div className="relative mb-2">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[var(--mabdaa-text-muted)]" />
            <Input
              className="pl-8"
              placeholder="Search models"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
            />
          </div>
          <ul className="max-h-56 overflow-y-auto sm:max-h-64">
            {filtered.length === 0 ? (
              <li className="px-2 py-3 text-xs text-[var(--mabdaa-text-muted)]">
                No ready models right now.
              </li>
            ) : (
              filtered.map((m) => (
                <li key={m.canonicalId}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full flex-col rounded-xl px-2 py-2 text-left hover:bg-[var(--mabdaa-bg-muted)]",
                      m.canonicalId === value && "bg-[var(--mabdaa-bg-muted)]",
                    )}
                    onClick={() => {
                      onChange(m.canonicalId);
                      setOpen(false);
                    }}
                  >
                    <span className="text-sm font-medium">{m.displayName}</span>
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
      ) : null}
    </div>
  );
}
