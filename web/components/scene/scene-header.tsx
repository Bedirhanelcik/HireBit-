"use client";

import { Logo } from "@/components/landing/logo";
import { LanguageSwitch } from "@/components/pixel/language-switch";
import { PixelButton } from "@/components/pixel/pixel-button";
import { useT } from "@/lib/i18n/client";

/** Top bar of an inner scene: logo, language and the way home. */
export function SceneHeader({ tone = "light", children }: { tone?: "light" | "dark"; children?: React.ReactNode }) {
  const t = useT();
  return (
    <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
      <Logo tone={tone} />
      <div className="flex flex-wrap items-center gap-3">
        {children}
        <LanguageSwitch tone={tone} />
        <PixelButton href="/" variant={tone === "dark" ? "dark" : "secondary"} size="sm" iconLeft="home">
          {t("nav.back")}
        </PixelButton>
      </div>
    </header>
  );
}
