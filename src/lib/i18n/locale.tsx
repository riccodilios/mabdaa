"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type Locale = "en" | "ar";

const STORAGE_KEY = "mabdaa.locale";

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  dir: "ltr" | "rtl";
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "ar") setLocaleState(saved);
    } catch {
      // ignore
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
      document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      dir: (locale === "ar" ? "rtl" : "ltr") as "ltr" | "rtl",
    }),
    [locale, setLocale],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    return {
      locale: "en" as Locale,
      setLocale: (_: Locale) => {},
      dir: "ltr" as const,
    };
  }
  return ctx;
}

export function greetingFor(params: {
  locale: Locale;
  displayName?: string | null;
  returning?: boolean;
  hour?: number;
}): string {
  const name =
    params.displayName?.trim().split(/\s+/)[0] ||
    (params.locale === "ar" ? "صديقي" : "friend");
  const hour = params.hour ?? new Date().getHours();

  if (params.locale === "ar") {
    if (params.returning) return `مرحبًا بعودتك، ${name}`;
    if (hour < 12) return `صباح الخير، ${name}`;
    if (hour < 18) return `أهلًا، ${name}`;
    return `مساء الخير، ${name}`;
  }

  if (params.returning) return `Welcome back, ${name}`;
  if (hour < 12) return `Good morning, ${name}`;
  if (hour < 18) return `Good afternoon, ${name}`;
  return `Good evening, ${name}`;
}

export function welcomeSubtitle(locale: Locale): string {
  return locale === "ar"
    ? "ابدأ محادثة جديدة متى شئت."
    : "Start a new conversation whenever you’re ready.";
}
