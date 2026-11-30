import Link from "next/link";
import { brand } from "@/lib/brand";
import { MabdaaLogo } from "@/components/brand/logo";

export function ClerkAuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mabdaa-grid-bg mabdaa-noise relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-8 flex items-center gap-3">
        <MabdaaLogo size={44} sizeLg={64} priority />
        <span className="flex items-baseline gap-2">
          <span
            className="text-2xl font-semibold tracking-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {brand.name}
          </span>
          <span
            lang="ar"
            dir="rtl"
            className="text-lg text-[var(--mabdaa-text-muted)]"
            style={{ fontFamily: "var(--font-arabic)" }}
          >
            {brand.arabicName}
          </span>
        </span>
      </Link>
      <div className="w-full max-w-[420px]">{children}</div>
      <p className="mt-8 max-w-sm text-center text-xs text-[var(--mabdaa-text-muted)]">
        {brand.tagline}
      </p>
    </div>
  );
}
