/**
 * Central brand configuration for Mabdaa (مبدأ).
 * Change name, colors, and domain here — UI reads from this module.
 */
export const brand = {
  name: "Mabdaa",
  arabicName: "مبدأ",
  meaning: "Principle",
  tagline: "INTELLIGENCE, WITHOUT BOUNDARIES.",
  heroHeadline: "One platform. Every horizon of intelligence.",
  heroSubhead:
    "Access multiple AI models, work in one intelligent workspace, and integrate them into your applications through one unified API.",
  description:
    "Mabdaa is a unified AI platform that gives individuals and developers access to multiple artificial intelligence models through one intelligent interface and one unified API.",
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
