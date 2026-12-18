"use client";

/** The one-time consent at the first save or application (KVKK). */

import { useId } from "react";

import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useT } from "@/lib/i18n/client";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

export function ConsentCheckbox({
  checked,
  onChange,
  tone = "light",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  tone?: "light" | "dark";
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <span className="relative mt-0.5 grid size-6 shrink-0 place-items-center">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            playSound("click");
            onChange(event.target.checked);
          }}
          className={cn(
            "peer absolute inset-0 cursor-pointer appearance-none border-[3px]",
            tone === "light" ? "border-ink bg-paper checked:bg-primary" : "border-primary-glow bg-night checked:bg-primary",
          )}
        />
        <PixelIcon name="check" size={16} className="pointer-events-none relative text-snow opacity-0 peer-checked:opacity-100" />
      </span>
      <label htmlFor={id} className="cursor-pointer text-sm">
        {t("consent.save")}{" "}
        <span className={tone === "light" ? "text-muted" : "text-muted-dark"}>{t("consent.note")}</span>
      </label>
    </div>
  );
}
