"use client";

import { Logo } from "@/components/landing/logo";
import { PixelButton } from "@/components/pixel/pixel-button";

/** Top bar of an inner scene: logo and the way home. */
export function SceneHeader({ tone = "light", children }: { tone?: "light" | "dark"; children?: React.ReactNode }) {
  return (
    <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
      <Logo tone={tone} />
      <div className="flex flex-wrap items-center gap-3">
        {children}
        <PixelButton href="/" variant={tone === "dark" ? "dark" : "secondary"} size="sm" iconLeft="home">
          Ana sayfa
        </PixelButton>
      </div>
    </header>
  );
}
