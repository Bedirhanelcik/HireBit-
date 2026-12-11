"use client";

import { useEffect, useSyncExternalStore } from "react";

import { PixelIcon } from "@/components/pixel/pixel-icon";
import { onSoundChange, playSound, preloadSounds, setSoundEnabled, soundEnabled } from "@/lib/sound/sound-manager";

/** Always visible, bottom right. The choice is remembered. */
export function SoundToggle() {
  const on = useSyncExternalStore(onSoundChange, soundEnabled, () => true);

  useEffect(() => {
    const warm = () => preloadSounds();
    window.addEventListener("pointerdown", warm, { once: true });
    window.addEventListener("keydown", warm, { once: true });
    return () => {
      window.removeEventListener("pointerdown", warm);
      window.removeEventListener("keydown", warm);
    };
  }, []);

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Sesi kapat" : "Sesi aç"}
      title={on ? "Sesi kapat" : "Sesi aç"}
      onClick={() => {
        setSoundEnabled(!on);
        if (!on) playSound("click");
      }}
      className="px-clip fixed bottom-4 right-4 z-[80] grid size-12 place-items-center border-[3px] border-ink bg-paper text-ink transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
    >
      <PixelIcon name={on ? "soundOn" : "soundOff"} size={24} />
    </button>
  );
}
