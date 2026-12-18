"use client";

/**
 * Pixel CV sheets drifting slowly behind the hero box (they pass under it,
 * never over). Loaded lazily by HeroBackdrop; off on phones and with
 * reduced motion.
 */

import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { CanvasTexture, DoubleSide, type Mesh, NearestFilter, SRGBColorSpace } from "three";

const COUNT = 7;

/** A 32x40 pixel page: frame, folded corner, "CV" block, text lines. */
function pageTexture(accent: string, dark: boolean): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 40;
  const g = canvas.getContext("2d")!;
  const ink = dark ? "#ececf1" : "#0e0e12";
  g.fillStyle = dark ? "#1b1b26" : "#ffffff";
  g.fillRect(0, 0, 32, 40);
  g.fillStyle = ink;
  g.fillRect(0, 0, 32, 1);
  g.fillRect(0, 39, 32, 1);
  g.fillRect(0, 0, 1, 40);
  g.fillRect(31, 0, 1, 40);
  g.fillRect(25, 0, 7, 1);
  g.fillStyle = accent;
  g.fillRect(4, 4, 10, 6);
  g.fillStyle = ink;
  for (const [y, w] of [
    [13, 20],
    [17, 24],
    [20, 18],
    [24, 22],
    [27, 16],
    [31, 23],
    [34, 12],
  ])
    g.fillRect(4, y, w, 1);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

interface Sheet {
  x: number;
  y: number;
  z: number;
  speed: number;
  spin: number;
  sway: number;
  phase: number;
  scale: number;
  accent: number;
}

/** Fixed pseudo-random layout, so every visit looks the same. */
function makeLayout(): Sheet[] {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: COUNT }, () => ({
    x: (rnd() - 0.5) * 28,
    y: (rnd() - 0.5) * 16,
    z: -5 - rnd() * 7,
    speed: 0.12 + rnd() * 0.2,
    spin: (rnd() - 0.5) * 0.4,
    sway: 0.3 + rnd() * 0.6,
    phase: rnd() * Math.PI * 2,
    scale: 0.42 + rnd() * 0.3,
    accent: Math.floor(rnd() * 3),
  }));
}

const LAYOUT = makeLayout();

function Papers({ dark }: { dark: boolean }) {
  const textures = useMemo(
    () => ["#7c3aed", "#a78bfa", "#5b21b6"].map((accent) => pageTexture(accent, dark)),
    [dark],
  );
  const sheets = LAYOUT;
  const heights = useRef(LAYOUT.map((sheet) => sheet.y));
  const meshes = useRef<(Mesh | null)[]>([]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    sheets.forEach((sheet, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      let y = heights.current[i] + sheet.speed * delta;
      if (y > 10) y = -10;
      heights.current[i] = y;
      mesh.position.set(sheet.x + Math.sin(t * 0.3 + sheet.phase) * sheet.sway, y, sheet.z);
      mesh.rotation.set(Math.sin(t * 0.4 + sheet.phase) * 0.35, t * sheet.spin + sheet.phase, Math.sin(t * 0.25 + sheet.phase) * 0.2);
    });
  });

  return (
    <>
      {sheets.map((sheet, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            meshes.current[i] = mesh;
          }}
          scale={sheet.scale}
        >
          <planeGeometry args={[1.6, 2]} />
          <meshBasicMaterial map={textures[sheet.accent]} side={DoubleSide} transparent opacity={0.75} />
        </mesh>
      ))}
    </>
  );
}

export default function FloatingPapers({ dark }: { dark: boolean }) {
  return (
    <Canvas camera={{ position: [0, 0, 10], fov: 55 }} dpr={[1, 1.5]} gl={{ antialias: false, alpha: true, powerPreference: "low-power" }} aria-hidden>
      <Papers dark={dark} />
    </Canvas>
  );
}
