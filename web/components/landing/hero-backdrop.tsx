"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import { currentTheme, onThemeChange } from "@/lib/theme";

const FloatingPapers = dynamic(() => import("@/components/landing/floating-papers"), { ssr: false });

const QUERY = "(min-width: 768px) and (prefers-reduced-motion: no-preference)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** The drifting papers behind the hero, only where 3D is welcome. */
export function HeroBackdrop() {
  const wanted = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
  const theme = useSyncExternalStore(onThemeChange, currentTheme, () => "light" as const);
  if (!wanted) return null;
  return (
    <div aria-hidden data-testid="floating-papers" className="pointer-events-none absolute inset-0 z-0">
      <FloatingPapers dark={theme === "dark"} />
    </div>
  );
}
