"use client";

import { Markdown } from "./markdown";
import { cn } from "@/lib/utils";

/** Renders assistant markdown with a soft stream reveal while tokens arrive. */
export function StreamingText({
  content,
  streaming,
  className,
}: {
  content: string;
  streaming?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "prose-mabdaa relative",
        streaming && "mabdaa-stream-glow",
        className,
      )}
    >
      <Markdown content={content || (streaming ? " " : "")} />
      {streaming ? (
        <span
          className="mt-1 inline-block h-4 w-1.5 animate-mabdaa-pulse-soft bg-[var(--mabdaa-accent)]"
          aria-hidden
        />
      ) : null}
    </div>
  );
}
