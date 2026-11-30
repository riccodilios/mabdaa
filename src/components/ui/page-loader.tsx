"use client";

import { ThinkingOrb } from "thinking-orbs";
import { cn } from "@/lib/utils";

/** Full-page / section loader — connecting/breathing orbs (distinct from chat composing). */
export function PageLoader({
  label = "Loading Mabdaa…",
  className,
  state = "connecting",
}: {
  label?: string;
  className?: string;
  state?: "connecting" | "breathing" | "shaping" | "listening";
}) {
  return (
    <div
      className={cn(
        "flex min-h-[40vh] flex-col items-center justify-center gap-4 px-4",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <div className="rounded-full border border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)] p-4 shadow-[0_0_40px_-12px_color-mix(in_oklab,var(--mabdaa-accent)_45%,transparent)]">
        <ThinkingOrb state={state} size={64} theme="dark" />
      </div>
      <p className="text-sm text-[var(--mabdaa-text-muted)]">{label}</p>
    </div>
  );
}
