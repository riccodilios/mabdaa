"use client";

import { useState } from "react";
import { useClerk } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useLocale, type Locale } from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

type Props = {
  email?: string | null;
  plan?: string | null;
};

function useSettingsCopy(locale: Locale) {
  return locale === "ar"
    ? {
        title: "الإعدادات",
        language: "اللغة",
        account: "الحساب",
        email: "البريد",
        plan: "الخطة",
        logout: "تسجيل الخروج",
        delete: "حذف الحساب",
        deleteWarn:
          "سيؤدي هذا إلى حذف حسابك نهائيًا وإخراجك من الجلسة. لا يمكن التراجع.",
        confirm: "تأكيد الحذف",
        cancel: "إلغاء",
        en: "English",
        ar: "العربية",
      }
    : {
        title: "Settings",
        language: "Language",
        account: "Account",
        email: "Email",
        plan: "Plan",
        logout: "Log out",
        delete: "Delete account",
        deleteWarn:
          "This permanently deletes your Mabdaa account and signs you out. This cannot be undone.",
        confirm: "Confirm delete",
        cancel: "Cancel",
        en: "English",
        ar: "العربية",
      };
}

function SettingsShell({
  email,
  plan,
  onLogout,
  onDelete,
  busy,
  error,
}: Props & {
  onLogout: () => void;
  onDelete: () => void;
  busy: "logout" | "delete" | null;
  error: string | null;
}) {
  const { locale, setLocale } = useLocale();
  const copy = useSettingsCopy(locale);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div
      className="mx-auto max-w-lg p-4 sm:p-6"
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <h1
        className="text-2xl font-semibold"
        style={{
          fontFamily:
            locale === "ar" ? "var(--font-arabic)" : "var(--font-display)",
        }}
      >
        {copy.title}
      </h1>

      <section className="mt-8">
        <h2 className="text-xs font-medium uppercase tracking-wide text-[var(--mabdaa-text-muted)]">
          {copy.language}
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(["en", "ar"] as Locale[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLocale(code)}
              className={cn(
                "rounded-xl border px-4 py-3 text-sm transition-colors",
                locale === code
                  ? "border-[var(--mabdaa-accent)] bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]"
                  : "border-[var(--mabdaa-border)] text-[var(--mabdaa-text-muted)] hover:bg-[var(--mabdaa-bg-muted)]",
              )}
              style={{
                fontFamily:
                  code === "ar" ? "var(--font-arabic)" : "var(--font-sans)",
              }}
            >
              {code === "en" ? copy.en : copy.ar}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xs font-medium uppercase tracking-wide text-[var(--mabdaa-text-muted)]">
          {copy.account}
        </h2>
        <div className="mt-3 space-y-3 text-sm">
          <div className="flex items-center justify-between border-b border-[var(--mabdaa-border-subtle)] py-3">
            <span className="text-[var(--mabdaa-text-muted)]">{copy.email}</span>
            <span className="max-w-[60%] truncate font-medium">
              {email ?? "—"}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-[var(--mabdaa-border-subtle)] py-3">
            <span className="text-[var(--mabdaa-text-muted)]">{copy.plan}</span>
            <span className="font-medium">{plan ?? "free"}</span>
          </div>
        </div>
      </section>

      <section className="mt-10 space-y-3">
        <Button
          type="button"
          variant="outline"
          className="w-full justify-center rounded-xl"
          disabled={busy !== null}
          onClick={onLogout}
        >
          {busy === "logout" ? "…" : copy.logout}
        </Button>

        {!confirmDelete ? (
          <Button
            type="button"
            variant="ghost"
            className="w-full justify-center rounded-xl text-[var(--mabdaa-danger)] hover:bg-[color-mix(in_oklab,var(--mabdaa-danger)_12%,transparent)] hover:text-[var(--mabdaa-danger)]"
            disabled={busy !== null}
            onClick={() => setConfirmDelete(true)}
          >
            {copy.delete}
          </Button>
        ) : (
          <div className="rounded-xl border border-[var(--mabdaa-danger)]/40 bg-[color-mix(in_oklab,var(--mabdaa-danger)_8%,transparent)] p-4">
            <p className="text-sm text-[var(--mabdaa-text-muted)]">
              {copy.deleteWarn}
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                className="flex-1 rounded-xl bg-[var(--mabdaa-danger)] hover:bg-[color-mix(in_oklab,var(--mabdaa-danger)_85%,white)]"
                disabled={busy !== null}
                onClick={onDelete}
              >
                {busy === "delete" ? "…" : copy.confirm}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="flex-1 rounded-xl"
                disabled={busy !== null}
                onClick={() => setConfirmDelete(false)}
              >
                {copy.cancel}
              </Button>
            </div>
          </div>
        )}
      </section>

      {error ? (
        <p className="mt-4 text-center text-xs text-[var(--mabdaa-danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SettingsWithClerk(props: Props) {
  const { signOut } = useClerk();
  const router = useRouter();
  const [busy, setBusy] = useState<"logout" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <SettingsShell
      {...props}
      busy={busy}
      error={error}
      onLogout={() => {
        setBusy("logout");
        setError(null);
        void signOut({ redirectUrl: "/" }).catch((e) => {
          setError(e instanceof Error ? e.message : "Logout failed");
          setBusy(null);
        });
      }}
      onDelete={() => {
        setBusy("delete");
        setError(null);
        void (async () => {
          try {
            const res = await fetch("/api/account", { method: "DELETE" });
            const data = await res.json().catch(() => ({}));
            if (!res.ok && !data.deletedLocally) {
              throw new Error(data.error ?? "Delete failed");
            }
            await signOut({ redirectUrl: "/" });
            router.replace("/");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Delete failed");
            setBusy(null);
          }
        })();
      }}
    />
  );
}

function SettingsLocal(props: Props) {
  const router = useRouter();
  return (
    <SettingsShell
      {...props}
      busy={null}
      error={null}
      onLogout={() => router.replace("/")}
      onDelete={() => router.replace("/")}
    />
  );
}

export function SettingsPanel(props: Props) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return <SettingsLocal {...props} />;
  }
  return <SettingsWithClerk {...props} />;
}
