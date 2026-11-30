"use client";

import { useEffect, useRef, useState } from "react";
import { Markdown } from "./markdown";
import { cn } from "@/lib/utils";

/**
 * Types assistant text out character-by-character toward `content`
 * so replies feel written, not dumped in chunks.
 */
export function StreamingText({
  content,
  streaming,
  className,
}: {
  content: string;
  streaming?: boolean;
  className?: string;
}) {
  const [shown, setShown] = useState("");
  const contentRef = useRef(content);
  contentRef.current = content;

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(content);
      return;
    }

    const id = window.setInterval(() => {
      const target = contentRef.current;
      setShown((prev) => {
        if (prev.length >= target.length) return target;
        const lag = target.length - prev.length;
        // Stay snappy when tokens arrive in bursts; still feel typed.
        const step = lag > 120 ? Math.ceil(lag / 10) : lag > 40 ? 5 : 2;
        return target.slice(0, prev.length + step);
      });
    }, 18);

    return () => window.clearInterval(id);
  }, [content, streaming]);

  // If content shrinks (regenerate), reset.
  useEffect(() => {
    setShown((prev) => (prev.length > content.length ? content : prev));
  }, [content]);

  const catchingUp = shown.length < content.length;
  const showCursor = Boolean(streaming || catchingUp);
  const done = !streaming && !catchingUp && shown.length === content.length;

  return (
    <div className={cn("prose-mabdaa relative", className)}>
      {done ? (
        <Markdown content={content} />
      ) : (
        <p className="whitespace-pre-wrap leading-relaxed">
          {shown}
          {showCursor ? (
            <span
              className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.12em] animate-mabdaa-pulse-soft bg-[var(--mabdaa-accent)] align-baseline"
              aria-hidden
            />
          ) : null}
        </p>
      )}
    </div>
  );
}
