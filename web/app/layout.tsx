import type { Metadata, Viewport } from "next";
import { Pixelify_Sans, Space_Mono } from "next/font/google";

import { AnonymousSession } from "@/components/identity/anonymous-session";
import { SceneTransitionProvider } from "@/components/motion/scene-transition";
import { SoundToggle } from "@/components/pixel/sound-toggle";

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${pixelify.variable} ${spaceMono.variable}`}>
      <body className="min-h-dvh antialiased">
        <a href="#main" className="skip-link">
          İçeriğe geç
        </a>
        <SceneTransitionProvider>
          <AnonymousSession />
          {children}
          <SoundToggle />
        </SceneTransitionProvider>
      </body>
    </html>
  );
}
