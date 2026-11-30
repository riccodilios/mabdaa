import { brand } from "@/lib/brand";

/** Shared Mabdaa theme for Clerk SignIn / SignUp / UserButton. */
export const mabdaaClerkAppearance = {
  layout: {
    logoPlacement: "inside",
    logoImageUrl: "/brand/mabdaa-logo.jpg",
    socialButtonsPlacement: "bottom",
    socialButtonsVariant: "blockButton",
    termsPageUrl: "/terms",
    privacyPageUrl: "/privacy",
    unsafe_disableDevelopmentModeWarnings: true,
  },
  variables: {
    colorPrimary: brand.colors.accent,
    colorBackground: brand.colors.surfaceElevated,
    colorInputBackground: brand.colors.surfaceMuted,
    colorInputText: brand.colors.text,
    colorText: brand.colors.text,
    colorTextSecondary: brand.colors.textMuted,
    colorDanger: "#e5484d",
    colorSuccess: "#30a46c",
    colorNeutral: brand.colors.border,
    borderRadius: "0.75rem",
    fontFamily: "var(--font-sans), system-ui, sans-serif",
    fontFamilyButtons: "var(--font-display), system-ui, sans-serif",
  },
  elements: {
    rootBox: "mx-auto w-full",
    card: "border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] shadow-none",
    headerTitle: "font-[family-name:var(--font-display)] tracking-tight",
    headerSubtitle: "text-[var(--mabdaa-text-muted)]",
    socialButtonsBlockButton:
      "border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-muted)]",
    formButtonPrimary:
      "bg-[var(--mabdaa-accent)] hover:bg-[var(--mabdaa-accent-hover)] shadow-none",
    footerActionLink: "text-[var(--mabdaa-accent)]",
    identityPreviewEditButton: "text-[var(--mabdaa-accent)]",
    formFieldInput:
      "border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-muted)] text-[var(--mabdaa-text)]",
    dividerLine: "bg-[var(--mabdaa-border)]",
    dividerText: "text-[var(--mabdaa-text-muted)]",
  },
};
