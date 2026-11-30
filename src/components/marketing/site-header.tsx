"use client";

import Link from "next/link";
import { Show, UserButton } from "@clerk/nextjs";
import { brand } from "@/lib/brand";
import { Button } from "@/components/ui/button";
import { MabdaaLogo } from "@/components/brand/logo";

const links = [
  { href: "/models", label: "Models" },
  { href: "/pricing", label: "Pricing" },
  { href: "/developers", label: "Developers" },
  { href: "/docs", label: "Docs" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  // Client-safe: secret key is not available in the browser
  const clerkOk = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--mabdaa-border-subtle)] bg-[color-mix(in_oklab,var(--mabdaa-bg)_85%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <MabdaaLogo size={30} className="text-[var(--mabdaa-text)]" />
          <span className="flex items-baseline gap-2">
            <span
              className="text-xl tracking-tight text-[var(--mabdaa-text)]"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {brand.name}
            </span>
            <span
              className="hidden text-lg text-[var(--mabdaa-text-muted)] sm:inline"
              style={{ fontFamily: "var(--font-arabic)" }}
              lang="ar"
              dir="rtl"
            >
              {brand.arabicName}
            </span>
          </span>
        </Link>
        <nav className="hidden items-center gap-6 md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="text-sm text-[var(--mabdaa-text-muted)] transition-colors hover:text-[var(--mabdaa-text)]"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {clerkOk ? (
            <Show
              when="signed-out"
              fallback={
                <>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/app/chat">Open workspace</Link>
                  </Button>
                  <UserButton />
                </>
              }
            >
              <Button variant="ghost" size="sm" asChild>
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/sign-up">Start exploring</Link>
              </Button>
            </Show>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/sign-up">Start exploring</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
