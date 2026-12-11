import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";

import { getTheme } from "@/lib/theme-server";
import { themeAttribute } from "@/lib/theme";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });

/**
 * Instrument Serif carries the display voice: it has one weight, which forces
 * hierarchy to come from size and spacing rather than from piling on weights.
 * A real fallback stack matters here because the display face is used at very
 * large sizes where a substitution is obvious.
 */
const displaySerif = Instrument_Serif({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  fallback: ["Iowan Old Style", "Palatino", "Georgia", "serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "IntenCareer — AI career intelligence",
    template: "%s · IntenCareer",
  },
  description:
    "IntenCareer reads your resume and the role, matches them factor by factor, and shows the reasoning behind every score. Job intelligence and a resume studio in one platform.",
  applicationName: "IntenCareer",
  openGraph: {
    type: "website",
    siteName: "IntenCareer",
    title: "IntenCareer — AI career intelligence",
    description:
      "Understand where you stand against a role, and rebuild your resume with evidence rather than guesswork.",
  },
  twitter: { card: "summary_large_image", title: "IntenCareer — AI career intelligence" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  // Both entries so the browser paints its own chrome (scrollbars, form
  // controls) to match whichever theme the page resolves to.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a09" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = await getTheme();
  const attribute = themeAttribute(theme);

  return (
    <html
      lang="en"
      // Absent when the user follows their OS, which is what lets the
      // prefers-color-scheme rules apply. Resolved on the server, so the first
      // paint is correct and there is no hydration mismatch.
      data-theme={attribute ?? undefined}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${displaySerif.variable}`}
    >
      <body className="min-h-dvh bg-bg font-sans text-fg antialiased">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
