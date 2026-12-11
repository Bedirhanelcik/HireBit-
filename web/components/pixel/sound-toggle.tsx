"use client";

import { useEffect, useSyncExternalStore } from "react";

import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useT } from "@/lib/i18n/client";
import { onSoundChange, playSound, preloadSounds, setSoundEnabled, soundEnabled } from "@/lib/sound/sound-manager";

/** Always visible in the corner dock. The choice is remembered. */
export function SoundToggle({ className }: { className: string }) {
  const t = useT();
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
      aria-label={on ? t("dock.soundOff") : t("dock.soundOn")}
      title={on ? t("dock.soundOff") : t("dock.soundOn")}
      onClick={() => {
        setSoundEnabled(!on);
        if (!on) playSound("click");
      }}
      className={className}
    >
      <PixelIcon name={on ? "soundOn" : "soundOff"} size={24} />
    </button>
  );
}
