"use client";

import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useLocale, useSetLocale, useT } from "@/lib/i18n/client";
import { isLocale, LOCALE_NAMES, LOCALES } from "@/lib/i18n/config";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

/** Interface language picker, shown in the page headers. */
export function LanguageSwitch({ tone = "light" }: { tone?: "light" | "dark" }) {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useT();
  return (
    <label className={cn("flex items-center gap-2 border-[3px] px-2 py-1 font-pixel font-small text-sm", tone === "dark" ? "border-paper/70 text-paper" : "border-ink text-ink")}>
      <PixelIcon name="globe" size={18} />
      <span className="sr-only">{t("lang.label")}</span>
      <select
        value={locale}
        onChange={(e) => {
          if (!isLocale(e.target.value)) return;
          playSound("click");
          setLocale(e.target.value);
        }}
        className="cursor-pointer bg-transparent outline-none [&>option]:text-black"
      >
        {LOCALES.map((code) => (
          <option key={code} value={code}>
            {LOCALE_NAMES[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
