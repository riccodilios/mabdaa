"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function TypedText({
  text,
  className,
  speedMs = 18,
  startDelayMs = 200,
  onDone,
  cursor = true,
}: {
  text: string;
  className?: string;
  speedMs?: number;
  startDelayMs?: number;
  onDone?: () => void;
  cursor?: boolean;
}) {
  const [shown, setShown] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setShown("");
    setDone(false);
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(text);
      setDone(true);
      onDone?.();
      return;
    }

    const start = window.setTimeout(() => {
      let i = 0;
      const tick = () => {
        if (cancelled) return;
        i += 1;
        setShown(text.slice(0, i));
        if (i >= text.length) {
          setDone(true);
          onDone?.();
          return;
        }
        window.setTimeout(tick, speedMs);
      };
      tick();
    }, startDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(start);
    };
  }, [text, speedMs, startDelayMs, onDone]);

  return (
    <span className={cn("whitespace-pre-wrap", className)}>
      {shown}
      {cursor && !done ? (
        <span className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.12em] animate-mabdaa-pulse-soft bg-[var(--mabdaa-accent)] align-baseline" />
      ) : null}
    </span>
  );
}
