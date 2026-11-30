import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import {
  Syne,
  IBM_Plex_Sans,
  IBM_Plex_Mono,
  IBM_Plex_Sans_Arabic,
} from "next/font/google";
import { brand } from "@/lib/brand";
import { isClerkConfigured } from "@/lib/env";
import { LocaleProvider } from "@/lib/i18n/locale";
import { mabdaaClerkAppearance } from "@/lib/clerk/appearance";
import "./globals.css";

const display = Syne({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const sans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const arabic = IBM_Plex_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: {
    default: `${brand.name} — ${brand.tagline}`,
    template: `%s · ${brand.name}`,
  },
  description: brand.description,
  metadataBase: new URL(brand.domain),
  icons: {
    icon: [{ url: "/brand/mabdaa-logo.png", type: "image/png" }],
    apple: [{ url: "/brand/mabdaa-logo.png", type: "image/png" }],
    shortcut: "/brand/mabdaa-logo.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Raise layout with the keyboard instead of panning the page away.
  interactiveWidget: "resizes-content",
};

function Providers({ children }: { children: React.ReactNode }) {
  const tree = <LocaleProvider>{children}</LocaleProvider>;
  if (isClerkConfigured()) {
    return (
      <ClerkProvider
        signInUrl="/sign-in"
        signUpUrl="/sign-up"
        signInFallbackRedirectUrl="/app/chat"
        signUpFallbackRedirectUrl="/app/chat"
        afterSignOutUrl="/"
        appearance={mabdaaClerkAppearance}
      >
        {tree}
      </ClerkProvider>
    );
  }
  return tree;
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${display.variable} ${sans.variable} ${mono.variable} ${arabic.variable} dark h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-[family-name:var(--font-sans)]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
