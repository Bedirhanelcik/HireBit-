"use client";

/**
 * Bottom-left controls, always visible: sound and light/dark. The chatbot
 * has the bottom-right corner.
 */

import { useSyncExternalStore } from "react";

import { SoundToggle } from "@/components/pixel/sound-toggle";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useT } from "@/lib/i18n/client";
import { playSound } from "@/lib/sound/sound-manager";
import { currentTheme, onThemeChange, setTheme } from "@/lib/theme";

const DOCK_BUTTON =
  "px-clip grid size-12 place-items-center border-[3px] border-ink bg-paper text-ink transition-transform hover:-translate-y-0.5 active:translate-y-0.5";

function ThemeToggle() {
  const t = useT();
  const theme = useSyncExternalStore(onThemeChange, currentTheme, () => "light" as const);
  const dark = theme === "dark";
  const label = dark ? t("dock.light") : t("dock.dark");
  return (
    <button
      type="button"
      aria-pressed={dark}
      aria-label={label}
      title={label}
      onClick={() => {
        playSound("click");
        setTheme(dark ? "light" : "dark");
      }}
      className={DOCK_BUTTON}
    >
      <PixelIcon name={dark ? "sun" : "moon"} size={22} />
    </button>
  );
}

export function CornerDock() {
  return (
    <div className="fixed bottom-4 left-4 z-[80] flex gap-2 print:hidden">
      <SoundToggle className={DOCK_BUTTON} />
      <ThemeToggle />
    </div>
  );
}
