"use client";

import { useEffect, useRef, useState } from "react";
import { Markdown } from "./markdown";
import { cn } from "@/lib/utils";

/**
 * Types assistant text out character-by-character toward `content`
 * so replies feel written, not dumped in chunks.
 * Uses the same Markdown renderer while typing and when done so size/position stay stable.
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
        const step = lag > 120 ? Math.ceil(lag / 10) : lag > 40 ? 5 : 2;
        return target.slice(0, prev.length + step);
      });
    }, 18);

    return () => window.clearInterval(id);
  }, [content, streaming]);

  useEffect(() => {
    setShown((prev) => (prev.length > content.length ? content : prev));
  }, [content]);

  const catchingUp = shown.length < content.length;
  const done = !streaming && !catchingUp && shown.length === content.length;
  const display = done ? content : shown;

  // No caret before the first token — avoids a lone blue line while waiting.
  if (!display) return null;

  return (
    <Markdown
      content={display}
      className={cn("text-sm leading-[1.7] sm:text-base", className)}
    />
  );
}
