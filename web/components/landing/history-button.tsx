"use client";

import { PixelButton } from "@/components/pixel/pixel-button";
import { useT } from "@/lib/i18n/client";

/** Shown only after the first saved resume or application (plan 2.1). */
export function HistoryButton() {
  const t = useT();
  return (
    <PixelButton href="/cvlerim" variant="secondary" size="sm">
      {t("nav.history")}
    </PixelButton>
  );
}
