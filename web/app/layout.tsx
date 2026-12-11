import type { Metadata, Viewport } from "next";
import { Pixelify_Sans, Space_Mono } from "next/font/google";

import { AnonymousSession } from "@/components/identity/anonymous-session";
import { SceneTransitionProvider } from "@/components/motion/scene-transition";
import { Assistant } from "@/components/assistant/assistant";
import { CornerDock } from "@/components/pixel/corner-dock";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";
import { THEME_BOOT } from "@/lib/theme";

import "./globals.css";

// Pixel face for headings, buttons and badges only; a readable mono for text.
const pixelify = Pixelify_Sans({
  variable: "--font-pixelify",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});
const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "CV.AI", template: "%s · CV.AI" },
  description:
    "Yapay zekâ ajanlarıyla CV'ni oluştur, simülasyon ilanlarıyla eşleştir, ATS puanını ve nedenlerini gör.",
  applicationName: "CV.AI",
};

export const viewport: Viewport = { themeColor: "#fafaf7" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${pixelify.variable} ${spaceMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <I18nProvider locale={locale}>
        <a href="#main" className="skip-link">
          İçeriğe geç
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
