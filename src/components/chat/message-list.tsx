"use client";

import { Copy, RefreshCw } from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import { Button } from "@/components/ui/button";
import { TypedText } from "@/components/ui/typed-text";
import { StreamingText } from "./streaming-text";
import { MabdaaLogo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

export type UiMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  streaming?: boolean;
};

const HELLO_EN =
  "// session.init()\n> hello, operator.\n> Mabdaa online — pick a lane, fire a prompt.\n> one key. many models. zero vendor juggling.";

export function MessageList({
  messages,
  onRegenerate,
  streaming,
}: {
  messages: UiMessage[];
  onRegenerate?: () => void;
  streaming?: boolean;
}) {
  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center sm:py-16">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] text-[var(--mabdaa-text)]">
          <MabdaaLogo size={32} />
        </div>
        <p
          className="text-xs tracking-[0.22em] text-[var(--mabdaa-text-muted)] uppercase"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Mabdaa · مبدأ
        </p>
        <div
          className="mt-6 max-w-md rounded-[14px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] px-4 py-4 text-left font-mono text-[13px] leading-relaxed text-[var(--mabdaa-text)] sm:px-5"
          dir="ltr"
        >
          <TypedText text={HELLO_EN} speedMs={14} startDelayMs={180} />
        </div>
        <p
          className="mt-4 max-w-sm text-sm text-[var(--mabdaa-text-muted)]"
          lang="ar"
          dir="rtl"
          style={{ fontFamily: "var(--font-arabic)" }}
        >
          أهلاً بك — ابدأ محادثة جديدة الآن.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6">
      {messages.map((m, idx) => (
        <div
          key={m.id}
          className={cn(
            "group animate-mabdaa-fade-up",
            m.role === "user" ? "flex justify-end" : "flex justify-start gap-3",
          )}
        >
          {m.role === "assistant" ? (
            <div className="mt-1 hidden shrink-0 sm:block">
              {m.streaming || (streaming && idx === messages.length - 1) ? (
                <ThinkingOrb
                  state="composing"
                  size={20}
                  theme="dark"
                  aria-label="Mabdaa is composing"
                />
              ) : (
                <div className="flex h-5 w-5 items-center justify-center text-[var(--mabdaa-accent)]">
                  <MabdaaLogo size={18} />
                </div>
              )}
            </div>
          ) : null}
          <div
            className={cn(
              "max-w-[92%] sm:max-w-[85%]",
              m.role === "user"
                ? "rounded-2xl bg-[var(--mabdaa-bg-muted)] px-3.5 py-2.5 text-sm sm:px-4 sm:py-3"
                : "w-full min-w-0",
            )}
          >
            {m.role === "assistant" ? (
              <>
                {m.streaming && !m.content ? (
                  <div className="flex items-center gap-3 py-1 sm:hidden">
                    <ThinkingOrb state="composing" size={20} theme="dark" />
                    <span className="text-xs text-[var(--mabdaa-text-muted)]">
                      Thinking…
                    </span>
                  </div>
                ) : null}
                <StreamingText content={m.content} streaming={m.streaming} />
                {!m.streaming && m.content ? (
                  <div className="mt-2 flex gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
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
