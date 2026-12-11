"use client";

/**
 * Picks the voxel CV on desktop and the flat pixel icon everywhere else
 * (phones, reduced motion, no WebGL). The 3D code loads only when used.
 */

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import { PixelIcon } from "@/components/pixel/pixel-icon";

const VoxelCv = dynamic(() => import("@/components/landing/voxel-cv"), {
  ssr: false,
  loading: () => <PixelIcon name="cv" size={128} />,
});

const QUERY = "(min-width: 768px) and (prefers-reduced-motion: no-preference)";

function hasWebGl() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function HeroArt() {
  const wants3d = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches && hasWebGl(),
    () => false,
  );
  if (!wants3d) return <PixelIcon name="cv" size={128} />;
  return (
    <div className="-my-8 size-48" data-testid="voxel-cv">
      <VoxelCv />
    </div>
  );
}
