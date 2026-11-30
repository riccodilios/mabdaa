"use client";

import { Copy, RefreshCw } from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import { Button } from "@/components/ui/button";
import { TypedText } from "@/components/ui/typed-text";
import { StreamingText } from "./streaming-text";
import { MabdaaLogo } from "@/components/brand/logo";
import {
  greetingFor,
  useLocale,
  welcomeSubtitle,
} from "@/lib/i18n/locale";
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
  streaming,
  displayName,
  returning = false,
  temporary = false,
}: {
  messages: UiMessage[];
  onRegenerate?: () => void;
  streaming?: boolean;
  displayName?: string | null;
  returning?: boolean;
  temporary?: boolean;
}) {
  const { locale, dir } = useLocale();

  if (messages.length === 0) {
    const hello = temporary
      ? locale === "ar"
        ? "محادثة مؤقتة"
        : "Temporary chat"
      : greetingFor({ locale, displayName, returning });
    const sub = temporary
      ? locale === "ar"
        ? "لن تُحفظ هذه المحادثة في السجل."
        : "This conversation won’t be saved to your history."
      : welcomeSubtitle(locale);

    return (
      <div
        className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center sm:py-16"
        dir={dir}
      >
        <MabdaaLogo size={56} sizeLg={88} priority className="mb-5 sm:mb-6" />
        <p
          className="max-w-lg text-xl font-semibold tracking-tight text-[var(--mabdaa-text)] sm:text-3xl"
          style={{
            fontFamily:
              locale === "ar" ? "var(--font-arabic)" : "var(--font-display)",
          }}
          lang={locale}
        >
          <TypedText text={hello} speedMs={22} startDelayMs={120} />
        </p>
        <p
          className="mt-2 max-w-md px-2 text-sm text-[var(--mabdaa-text-muted)] sm:mt-3 sm:text-base"
          style={{
            fontFamily: locale === "ar" ? "var(--font-arabic)" : undefined,
          }}
          lang={locale}
        >
          {sub}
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
            m.role === "user"
              ? "flex justify-end"
              : "flex items-start justify-start gap-3",
          )}
        >
          {m.role === "assistant" ? (
            <div
              className="hidden h-[1.7em] w-8 shrink-0 items-center justify-center text-sm sm:flex sm:w-9 sm:text-base"
              aria-hidden={!(m.streaming || (streaming && idx === messages.length - 1))}
            >
              {m.streaming || (streaming && idx === messages.length - 1) ? (
                <ThinkingOrb
                  state="composing"
                  size={32}
                  theme="dark"
                  aria-label="Mabdaa is composing"
                />
              ) : (
                <MabdaaLogo size={28} sizeLg={32} />
              )}
            </div>
          ) : null}
          <div
            className={cn(
              "max-w-[92%] sm:max-w-[85%]",
              m.role === "user"
                ? "rounded-2xl bg-[var(--mabdaa-bg-muted)] px-3.5 py-2.5 text-sm sm:px-4 sm:py-3 sm:text-base"
                : "min-w-0 flex-1 pt-[0.15em]",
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
