"use client";

import Link from "next/link";
import { SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import { brand } from "@/lib/brand";
import { Button } from "@/components/ui/button";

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
        <Link href="/" className="flex items-baseline gap-2">
          <span
            className="font-[family-name:var(--font-display)] text-xl tracking-tight text-[var(--mabdaa-text)]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {brand.name}
          </span>
          <span
            className="text-lg text-[var(--mabdaa-text-muted)]"
            style={{ fontFamily: "var(--font-arabic)" }}
            lang="ar"
            dir="rtl"
          >
            {brand.arabicName}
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
            <>
              <SignedOut>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/sign-in">Sign in</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link href="/sign-up">Start exploring</Link>
                </Button>
              </SignedOut>
              <SignedIn>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/app">Open workspace</Link>
                </Button>
                <UserButton afterSignOutUrl="/" />
              </SignedIn>
            </>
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
