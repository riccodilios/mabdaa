"use client";

import { Copy, RefreshCw } from "lucide-react";
import { Markdown } from "./markdown";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type UiMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  streaming?: boolean;
};

export function MessageList({
  messages,
  onRegenerate,
}: {
  messages: UiMessage[];
  onRegenerate?: () => void;
}) {
  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
        <p
          className="text-2xl font-semibold tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Mabdaa
        </p>
        <p
          className="mt-1 text-lg text-[var(--mabdaa-text-muted)]"
          lang="ar"
          dir="rtl"
          style={{ fontFamily: "var(--font-arabic)" }}
        >
          مبدأ
        </p>
        <p className="mt-4 max-w-md text-sm text-[var(--mabdaa-text-muted)]">
          Start a conversation. Choose a model from your configured free
          inference backends, then send a message.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6">
      {messages.map((m, idx) => (
        <div
          key={m.id}
          className={cn(
            "group",
            m.role === "user" ? "flex justify-end" : "flex justify-start",
          )}
        >
          <div
            className={cn(
              "max-w-[92%] sm:max-w-[85%]",
              m.role === "user"
                ? "rounded-[14px] bg-[var(--mabdaa-bg-muted)] px-4 py-3 text-sm"
                : "w-full",
            )}
          >
            {m.role === "assistant" ? (
              <>
                <Markdown content={m.content || (m.streaming ? "▍" : "")} />
                {m.streaming ? (
                  <span className="mt-1 inline-block h-4 w-1.5 animate-mabdaa-pulse-soft bg-[var(--mabdaa-accent)]" />
                ) : null}
                {!m.streaming && m.content ? (
                  <div className="mt-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => navigator.clipboard.writeText(m.content)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </Button>
                    {idx === messages.length - 1 && onRegenerate ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={onRegenerate}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Regenerate
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="whitespace-pre-wrap">{m.content}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
