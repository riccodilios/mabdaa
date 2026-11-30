"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ghost, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVisualViewportInset } from "@/hooks/use-visual-viewport";
import { Composer } from "./composer";
import { MessageList, type UiMessage } from "./message-list";
import { cn } from "@/lib/utils";

export function ChatWorkspace({
  conversationId,
  initialMessages = [],
  initialModel = "",
  displayName,
  returning = false,
  temporary = false,
}: {
  conversationId?: string;
  initialMessages?: UiMessage[];
  initialModel?: string;
  displayName?: string | null;
  returning?: boolean;
  /** Ephemeral session — not saved to history. */
  temporary?: boolean;
}) {
  const [model, setModel] = useState(initialModel);
  const [messages, setMessages] = useState<UiMessage[]>(initialMessages);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const convIdRef = useRef<string | undefined>(conversationId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const keyboardInset = useVisualViewportInset();

  const scrollToLatest = useCallback((smooth = true) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }, []);

  useEffect(() => {
    scrollToLatest(true);
  }, [messages, scrollToLatest]);

  useEffect(() => {
    if (keyboardInset > 0) scrollToLatest(false);
  }, [keyboardInset, scrollToLatest]);

  const send = useCallback(
    async (text: string, regenerate = false) => {
      setError(null);
      let nextMessages = messages;

      if (!regenerate) {
        const userMsg: UiMessage = {
          id: `u-${Date.now()}`,
          role: "user",
          content: text,
        };
        nextMessages = [...messages, userMsg];
        setMessages(nextMessages);
      } else {
        const withoutLastAssistant = [...messages];
        if (
          withoutLastAssistant[withoutLastAssistant.length - 1]?.role ===
          "assistant"
        ) {
          withoutLastAssistant.pop();
        }
        nextMessages = withoutLastAssistant;
        setMessages(nextMessages);
      }

      const assistantId = `a-${Date.now()}`;
      setMessages((m) => [
        ...m,
        { id: assistantId, role: "assistant", content: "", streaming: true },
      ]);
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: temporary ? null : convIdRef.current,
            model: model || "mabdaa/auto",
            stream: true,
            temporary: temporary || undefined,
            messages: nextMessages
              .filter((m) => m.role === "user" || m.role === "assistant")
              .map((m) => ({ role: m.role, content: m.content })),
          }),
        });

        if (!res.ok || !res.body) {
          const err = await res.json().catch(() => ({}));
          throw new Error(
            err?.error?.message ?? `Request failed (${res.status})`,
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let eventName = "message";
        let createdTitle: string | undefined;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n");
          buffer = parts.pop() ?? "";

          for (const line of parts) {
            if (line.startsWith("event:")) {
              eventName = line.slice(6).trim();
              continue;
            }
            if (!line.startsWith("data:")) continue;
            const data = JSON.parse(line.slice(5).trim());

            if (eventName === "conversation" && data.id && !temporary) {
              convIdRef.current = data.id;
              createdTitle =
                typeof data.title === "string" ? data.title : createdTitle;
              // Soft URL update — never remount the workspace mid-stream.
              if (!conversationId && typeof window !== "undefined") {
                window.history.replaceState(
                  window.history.state,
                  "",
                  `/app/chat/${data.id}`,
                );
              }
            }
            if (eventName === "token" && data.content) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + data.content }
                    : m,
                ),
              );
            }
            if (eventName === "error") {
              throw new Error(data.message ?? "Stream error");
            }
            if (eventName === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: data.content ?? m.content,
                        streaming: false,
                      }
                    : m,
                ),
              );
              if (!temporary && convIdRef.current && !conversationId) {
                window.dispatchEvent(
                  new CustomEvent("mabdaa:conversation-upsert", {
                    detail: {
                      id: convIdRef.current,
                      title:
                        createdTitle ??
                        nextMessages.find((m) => m.role === "user")?.content.slice(
                          0,
                          80,
                        ) ??
                        "New conversation",
                    },
                  }),
                );
              }
            }
          }
        }
      } catch (e) {
        if ((e as Error).name === "AbortError") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, streaming: false } : m,
            ),
          );
        } else {
          setError(e instanceof Error ? e.message : "Chat failed");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    streaming: false,
                    content:
                      m.content ||
                      (e instanceof Error
                        ? e.message
                        : "Sorry — the request failed. Try another model or retry shortly."),
                  }
                : m,
            ),
          );
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [messages, model, conversationId, temporary],
  );

  return (
    <div
      className="flex min-h-0 w-full flex-col"
      style={{
        height: keyboardInset > 0 ? `calc(100% - ${keyboardInset}px)` : "100%",
        maxHeight:
          keyboardInset > 0 ? `calc(100% - ${keyboardInset}px)` : "100%",
      }}
    >
      {/* Desktop top-right actions (mobile already has these in the app header) */}
      <div className="hidden h-12 shrink-0 items-center justify-end gap-0.5 border-b border-[var(--mabdaa-border-subtle)] px-3 md:flex">
        <Button
          size="sm"
          variant="ghost"
          className={cn(
            "h-9 gap-2 px-2.5",
            temporary && "bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]",
          )}
          asChild
        >
          <Link href="/app/chat?temp=1" title="Temporary chat">
            <Ghost className="h-4 w-4" />
            <span className="text-sm">Temporary</span>
          </Link>
        </Button>
        <Button size="sm" variant="ghost" className="h-9 gap-2 px-2.5" asChild>
          <Link href="/app/chat" title="New chat">
            <MessageSquarePlus className="h-4 w-4" />
            <span className="text-sm">New chat</span>
          </Link>
        </Button>
      </div>
      {temporary ? (
        <div className="shrink-0 border-b border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-muted)] px-3 py-2 text-center text-[11px] text-[var(--mabdaa-text-muted)] sm:text-xs">
          Temporary chat — this conversation won’t be saved.
        </div>
      ) : null}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch]"
      >
        <MessageList
          messages={messages}
          streaming={streaming}
          displayName={displayName}
          returning={returning}
          temporary={temporary}
          onRegenerate={
            messages.some((m) => m.role === "user")
              ? () => send("", true)
              : undefined
          }
        />
        <div ref={bottomRef} className="h-px w-full shrink-0" />
      </div>
      {error ? (
        <p className="shrink-0 px-4 text-center text-xs text-[var(--mabdaa-danger)]">
          {error}
        </p>
      ) : null}
      <Composer
        model={model}
        onModelChange={setModel}
        onSend={(t) => send(t)}
        streaming={streaming}
        onStop={() => abortRef.current?.abort()}
        onFocusInput={() => scrollToLatest(false)}
      />
    </div>
  );
}
