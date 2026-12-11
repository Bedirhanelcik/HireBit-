"use client";

/** The one-time consent at the first save or application (KVKK). */

import { useId } from "react";

import { PixelIcon } from "@/components/pixel/pixel-icon";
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
        <PixelIcon name="check" size={16} className="pointer-events-none relative text-paper opacity-0 peer-checked:opacity-100" />
      </span>
      <label htmlFor={id} className="cursor-pointer text-sm">
        Bilgilerim tekrar kullanmak için kaydedilsin.{" "}
        <span className={tone === "light" ? "text-muted" : "text-muted-dark"}>
          Ad, soyad, e-posta, telefon ve şehir CV&apos;nden alınır. İstediğin zaman silebilirsin.
        </span>
      </label>
    </div>
  );
}
