import { brand } from "@/lib/brand";

/** Shared Mabdaa theme for Clerk SignIn / SignUp / UserButton. */
export const mabdaaClerkAppearance = {
  // Clerk Core 3 / v7: layout → options
  options: {
    logoPlacement: "inside" as const,
    logoImageUrl: "/brand/mabdaa-logo.png",
    socialButtonsPlacement: "bottom" as const,
    socialButtonsVariant: "blockButton" as const,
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
    colorTextOnPrimaryBackground: "#ffffff",
    colorDanger: "#e5484d",
    colorSuccess: "#30a46c",
    colorNeutral: brand.colors.textMuted,
    borderRadius: "0.75rem",
    fontFamily: "var(--font-sans), system-ui, sans-serif",
    fontFamilyButtons: "var(--font-display), system-ui, sans-serif",
  },
  elements: {
    rootBox: "mx-auto w-full",
    card: "border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] shadow-none",
    headerTitle: "font-[family-name:var(--font-display)] tracking-tight text-[var(--mabdaa-text)]",
    headerSubtitle: "text-[var(--mabdaa-text-muted)]",
    socialButtonsBlockButton:
      "!border !border-[var(--mabdaa-border)] !bg-[var(--mabdaa-bg-muted)] !text-[var(--mabdaa-text)] hover:!bg-[var(--mabdaa-bg)]",
    socialButtonsBlockButtonText: "!text-[var(--mabdaa-text)] font-medium",
    socialButtonsProviderIcon__apple: "brightness-0 invert",
    formButtonPrimary:
      "bg-[var(--mabdaa-accent)] hover:bg-[var(--mabdaa-accent-hover)] !text-white shadow-none",
    footerActionLink: "text-[var(--mabdaa-accent)]",
    identityPreviewEditButton: "text-[var(--mabdaa-accent)]",
    formFieldInput:
      "border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-muted)] !text-[var(--mabdaa-text)] placeholder:!text-[var(--mabdaa-text-muted)]",
    formFieldLabel: "!text-[var(--mabdaa-text)]",
    dividerLine: "bg-[var(--mabdaa-border)]",
    dividerText: "text-[var(--mabdaa-text-muted)]",
    footer: "[&_.cl-internal-b3fm6y]:hidden",
    footerPages: "text-[var(--mabdaa-text-muted)]",
  },
};
