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

    const preferred =
      models.find(
        (m) =>
          m.routingBackend === "freellmapi" &&
          (m.displayName === "auto" ||
            m.canonicalId.endsWith("/auto") ||
            m.canonicalId.includes("/freellmapi/auto")),
      ) ??
      models.find((m) => m.routingBackend === "freellmapi") ??
      models[0];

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
    <div className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-w-[240px] justify-between gap-2"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="truncate">
          {loading
            ? "Loading models…"
            : selected?.displayName ?? "Select model"}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </Button>
      {open ? (
        <div className="absolute left-0 top-full z-50 mt-2 w-[320px] rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-2 shadow-xl">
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
          <ul className="max-h-64 overflow-y-auto">
            {filtered.length === 0 ? (
              <li className="px-2 py-3 text-xs text-[var(--mabdaa-text-muted)]">
                No models available. Configure backends or enable the test
                adapter.
              </li>
            ) : (
              filtered.map((m) => (
                <li key={m.canonicalId}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full flex-col rounded-lg px-2 py-2 text-left hover:bg-[var(--mabdaa-bg-muted)]",
                      m.canonicalId === value && "bg-[var(--mabdaa-bg-muted)]",
                    )}
                    onClick={() => {
                      onChange(m.canonicalId);
                      setOpen(false);
                    }}
                  >
                    <span className="text-sm font-medium">{m.displayName}</span>
                    <span className="text-xs text-[var(--mabdaa-text-muted)]">
                      {m.provider} · {m.routingBackend} · {m.tier}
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
