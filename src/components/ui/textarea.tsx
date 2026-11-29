import * as React from "react";
import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "flex min-h-[80px] w-full rounded-[10px] border border-[var(--afaq-border)] bg-[var(--afaq-bg-elevated)] px-3 py-2 text-sm text-[var(--afaq-text)] placeholder:text-[var(--afaq-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--afaq-accent)] disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    ref={ref}
    {...props}
  />
));
Textarea.displayName = "Textarea";
