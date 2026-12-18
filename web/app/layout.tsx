import type { Metadata, Viewport } from "next";
import { Tiny5, Space_Mono } from "next/font/google";

import { AnonymousSession } from "@/components/identity/anonymous-session";
import { SceneTransitionProvider } from "@/components/motion/scene-transition";
import { Assistant } from "@/components/assistant/assistant";
import { CornerDock } from "@/components/pixel/corner-dock";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale, getT } from "@/lib/i18n/server";
import { THEME_BOOT } from "@/lib/theme";

import "./globals.css";

// Pixel face for headings, buttons and badges only; a readable mono for text.
// Tiny5 over Pixelify Sans: Pixelify's C reads as an O ("OV" for "CV").
const pixelify = Tiny5({
  variable: "--font-pixelify",
  subsets: ["latin", "latin-ext", "cyrillic", "greek"],
  weight: "400",
  display: "swap",
});
const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: { default: "HireBit", template: "%s · HireBit" },
    description: t("meta.description"),
    applicationName: "HireBit",
  };
}

export const viewport: Viewport = { themeColor: "#fafaf7" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, t] = await Promise.all([getLocale(), getT()]);
  return (
    <html lang={locale} className={`${pixelify.variable} ${spaceMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <I18nProvider locale={locale}>
        <a href="#main" className="skip-link">
          {t("common.skipLink")}
        </a>
        <SceneTransitionProvider>
          <AnonymousSession />
          {children}
          <CornerDock />
          <Assistant />
        </SceneTransitionProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
