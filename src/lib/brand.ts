/**
 * Central brand configuration for Mabdaa (مبدأ).
 * Change name, colors, and domain here — UI reads from this module.
 */
export const brand = {
  name: "Mabdaa",
  arabicName: "مبدأ",
  meaning: "Principle",
  tagline: "YOUR FREE API KEY FOR AI-POWERED PRODUCTS.",
  heroHeadline: "Ship AI products on one free API key.",
  heroSubhead:
    "Chat, route, and integrate dozens of live models through one Mabdaa key — built for builders who want inference without juggling vendor accounts.",
  description:
    "Mabdaa is a free, open-source API key for AI-powered products: one OpenAI-compatible endpoint, a mobile-ready chat workspace, and a live multi-model catalogue — no paid plans.",
  /** Live ready-model headline for marketing (synced from FreeLLMAPI). */
  modelBenchmarkFloor: 40,
  domain: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  apiDomain: process.env.NEXT_PUBLIC_MABDAA_API_URL ?? "http://localhost:3000/v1",
  colors: {
    accent: "#4F6BED",
    accentMuted: "#3A4FB8",
    surface: "#0B0D12",
    surfaceElevated: "#12151C",
    surfaceMuted: "#1A1E28",
    border: "#2A3040",
    text: "#F2F4F8",
    textMuted: "#9AA3B5",
  },
  fonts: {
    display: "var(--font-display)",
    sans: "var(--font-sans)",
    mono: "var(--font-mono)",
    arabic: "var(--font-arabic)",
  },
} as const;

export type Brand = typeof brand;
