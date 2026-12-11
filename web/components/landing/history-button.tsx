"use client";

import { PixelButton } from "@/components/pixel/pixel-button";

/** Shown only after the first saved resume or application (plan 2.1). */
export function HistoryButton() {
  return (
    <PixelButton href="/cvlerim" variant="secondary" size="sm">
      CV&apos;lerim / Başvurularım
    </PixelButton>
  );
}
