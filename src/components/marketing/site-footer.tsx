import Link from "next/link";
import { brand } from "@/lib/brand";
import { MabdaaLogo } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--mabdaa-border-subtle)] bg-[var(--mabdaa-bg-elevated)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2.5">
            <MabdaaLogo size={28} sizeLg={40} />
            <div className="flex items-baseline gap-2">
              <span
                className="text-lg font-semibold"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {brand.name}
              </span>
              <span
                lang="ar"
                dir="rtl"
                className="text-[var(--mabdaa-text-muted)]"
                style={{ fontFamily: "var(--font-arabic)" }}
              >
                {brand.arabicName}
              </span>
            </div>
          </div>
          <p className="mt-3 max-w-md text-sm text-[var(--mabdaa-text-muted)]">
            {brand.tagline}
          </p>
          <p className="mt-2 max-w-md text-sm text-[var(--mabdaa-text-muted)]">
            Your free API key for AI-powered products — chat workspace, live
            multi-model routing, and one OpenAI-compatible developer API.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-medium">Product</h3>
          <ul className="mt-3 space-y-2 text-sm text-[var(--mabdaa-text-muted)]">
            <li>
              <Link href="/models">Models</Link>
            </li>
            <li>
              <Link href="/pricing">Pricing</Link>
            </li>
            <li>
              <Link href="/app">Workspace</Link>
            </li>
            <li>
              <Link href="/developers">API</Link>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-medium">Company</h3>
          <ul className="mt-3 space-y-2 text-sm text-[var(--mabdaa-text-muted)]">
            <li>
              <Link href="/about">About</Link>
            </li>
            <li>
              <Link href="/docs">Documentation</Link>
            </li>
            <li>
              <Link href="/privacy">Privacy</Link>
            </li>
            <li>
              <Link href="/terms">Terms</Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-[var(--mabdaa-border-subtle)] py-4 text-center text-xs text-[var(--mabdaa-text-muted)]">
        © {new Date().getFullYear()} {brand.name}. Built for developers and
        explorers.
      </div>
    </footer>
  );
}
