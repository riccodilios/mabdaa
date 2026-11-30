"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Square } from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ModelSelector } from "./model-selector";
import { cn } from "@/lib/utils";

export function Composer({
  model,
  onModelChange,
  onSend,
  onStop,
  streaming,
  disabled,
  onFocusInput,
}: {
  model: string;
  onModelChange: (id: string) => void;
  onSend: (text: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  /** Called when the message field is focused (e.g. keep latest messages visible). */
  onFocusInput?: () => void;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || streaming || disabled) return;
    onSend(trimmed);
    setText("");
    ref.current?.focus();
  };

  return (
    <div
      className={cn(
        "safe-bottom w-full shrink-0 border-t border-[var(--mabdaa-border-subtle)]",
        "bg-[color-mix(in_oklab,var(--mabdaa-bg)_94%,transparent)] px-2 pb-2 pt-2 backdrop-blur-md sm:p-4",
      )}
    >
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5 sm:mb-2">
          <ModelSelector value={model} onChange={onModelChange} />
          {streaming ? (
            <span className="flex items-center gap-1.5 text-xs text-[var(--mabdaa-text-muted)]">
              <ThinkingOrb state="working" size={20} theme="dark" />
              Running
            </span>
          ) : (
            <span className="hidden text-xs text-[var(--mabdaa-text-muted)] sm:inline">
              Enter · Shift+Enter
            </span>
          )}
        </div>
        <div
          className={cn(
            "flex items-end gap-1.5 rounded-2xl border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-1.5 sm:gap-2 sm:p-2",
            "focus-within:border-[var(--mabdaa-accent)] focus-within:ring-1 focus-within:ring-[var(--mabdaa-accent)]",
          )}
        >
          <Textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => {
              onFocusInput?.();
              // After keyboard animation, keep caret area in view inside the shell.
              window.setTimeout(() => onFocusInput?.(), 300);
            }}
            placeholder="Message Mabdaa…"
            rows={1}
            enterKeyHint="send"
            className="max-h-36 min-h-[44px] flex-1 resize-none border-0 bg-transparent px-2 py-2.5 text-[16px] leading-snug focus-visible:ring-0 sm:max-h-40 sm:text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            disabled={disabled}
          />
          {streaming ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="h-11 w-11 shrink-0 rounded-xl"
              onClick={onStop}
              aria-label="Stop"
            >
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-xl"
              onClick={submit}
              disabled={!text.trim() || disabled}
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
