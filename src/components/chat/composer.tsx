"use client";

import { useRef, useState } from "react";
import { Paperclip, Send, Square } from "lucide-react";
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
}: {
  model: string;
  onModelChange: (id: string) => void;
  onSend: (text: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || streaming || disabled) return;
    onSend(trimmed);
    setText("");
    ref.current?.focus();
  };

  return (
    <div className="border-t border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg)] p-3 sm:p-4">
      <div className="mx-auto max-w-3xl">
        <div className="mb-2 flex items-center justify-between gap-2">
          <ModelSelector value={model} onChange={onModelChange} />
          <span className="text-xs text-[var(--mabdaa-text-muted)]">
            Enter to send · Shift+Enter for newline
          </span>
        </div>
        <div
          className={cn(
            "rounded-[14px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-2",
            "focus-within:ring-2 focus-within:ring-[var(--mabdaa-accent)]",
          )}
        >
          <Textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message Mabdaa…"
            className="min-h-[72px] resize-none border-0 bg-transparent focus-visible:ring-0"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            disabled={disabled}
          />
          <div className="flex items-center justify-between px-1 pb-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled
              title="File uploads: architecture ready; enable when storage is configured"
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            {streaming ? (
              <Button type="button" size="sm" variant="secondary" onClick={onStop}>
                <Square className="h-3.5 w-3.5" />
                Stop
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={submit}
                disabled={!text.trim() || disabled}
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
