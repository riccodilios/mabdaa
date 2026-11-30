import { SettingsNav } from "@/components/app/settings-nav";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl">
        <div className="px-4 pt-6 sm:px-6">
          <h1
            className="text-2xl font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--mabdaa-text-muted)]">
            Mabdaa is free and open source — no paid plans.
          </p>
        </div>
        <SettingsNav />
        {children}
      </div>
    </div>
  );
}
