import { cn } from "@/lib/utils";
import { Skeleton } from "./skeleton";

/** Full-page route skeleton — preferred over orbs for navigation waits. */
export function PageLoader({
  label,
  className,
  variant = "app",
}: {
  label?: string;
  className?: string;
  /** @deprecated Orbs removed; kept for call-site compatibility. */
  state?: string;
  variant?: "app" | "chat" | "marketing" | "models";
}) {
  return (
    <div
      className={cn("flex min-h-[40vh] flex-col", className)}
      role="status"
      aria-live="polite"
      aria-label={label ?? "Loading"}
    >
      {variant === "chat" ? <ChatSkeleton /> : null}
      {variant === "app" ? <AppSkeleton /> : null}
      {variant === "marketing" ? <MarketingSkeleton /> : null}
      {variant === "models" ? <ModelsSkeleton /> : null}
      <span className="sr-only">{label ?? "Loading"}</span>
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="flex h-full min-h-[70vh] flex-col">
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-3 py-6 sm:px-4">
        <div className="flex justify-end">
          <Skeleton className="h-12 w-[55%] max-w-xs rounded-2xl" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="mt-1 hidden h-7 w-7 shrink-0 rounded-full sm:block" />
          <div className="w-full max-w-[85%] space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-[92%]" />
            <Skeleton className="h-4 w-[70%]" />
          </div>
        </div>
        <div className="flex justify-end">
          <Skeleton className="h-10 w-[42%] max-w-[14rem] rounded-2xl" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="mt-1 hidden h-7 w-7 shrink-0 rounded-full sm:block" />
          <div className="w-full max-w-[80%] space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-[88%]" />
            <Skeleton className="h-4 w-[60%]" />
          </div>
        </div>
      </div>
      <div className="safe-bottom border-t border-[var(--mabdaa-border-subtle)] p-3 sm:p-4">
        <div className="mx-auto max-w-3xl space-y-2">
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function AppSkeleton() {
  return (
    <div className="flex h-full min-h-[70vh]">
      <div className="hidden w-[260px] shrink-0 flex-col gap-3 border-r border-[var(--mabdaa-border-subtle)] p-3 md:flex">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-[85%]" />
        <div className="mt-4 space-y-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-[90%]" />
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <ChatSkeleton />
      </div>
    </div>
  );
}

function MarketingSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-16 sm:py-24">
      <Skeleton className="h-10 w-40" />
      <Skeleton className="h-14 w-full max-w-2xl" />
      <Skeleton className="h-6 w-full max-w-md" />
      <div className="flex gap-3">
        <Skeleton className="h-11 w-36 rounded-xl" />
        <Skeleton className="h-11 w-36 rounded-xl" />
      </div>
      <div className="grid gap-4 pt-10 sm:grid-cols-3">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
    </div>
  );
}

function ModelsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-10">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-5 w-72" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
