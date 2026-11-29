import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

export function MarketingShell({
  children,
  title,
  description,
}: {
  children: React.ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h1
            className="text-3xl font-semibold tracking-tight sm:text-4xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {title}
          </h1>
          {description ? (
            <p className="mt-3 max-w-2xl text-[var(--mabdaa-text-muted)]">
              {description}
            </p>
          ) : null}
          <div className="mt-10">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
