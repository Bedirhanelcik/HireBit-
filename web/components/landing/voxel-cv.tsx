"use client";

/**
 * The CV icon as voxels, turning slowly (plan 4.1: landing hero only).
 * Loaded lazily by HeroArt; never rendered on phones or with reduced motion.
 */

import { Canvas, useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { Color, type Group, type InstancedMesh, Object3D } from "three";

import { ICONS } from "@/components/pixel/pixel-icon";

const INK = new Color("#0e0e12");
const PAPER = new Color("#fafaf7");
const PRIMARY = new Color("#7c3aed");

function cells() {
  const grid = ICONS.cv;
  const ink: [number, number][] = [];
  for (let y = 0; y < grid.length; y++)
    for (let x = 0; x < grid[y].length; x++) if (grid[y][x] === "#") ink.push([x - 7.5, 7.5 - y]);
  // The paper behind the outline, so the page reads as a sheet.
  const paper: [number, number][] = [];
  for (let y = 1; y < 14; y++) for (let x = 3; x < 13; x++) if (grid[y][x] === ".") paper.push([x - 7.5, 7.5 - y]);
  return { ink, paper };
}

const { ink, paper } = cells();
// The "CV" letters (grid rows 5-8, inside the frame) stand out in purple.
const letters = ink.filter(([x, y]) => y <= 2.5 && y >= -0.5 && Math.abs(x) < 4);
const outline = ink.filter((p) => !letters.includes(p));

function Voxels({ points, color, depth, z }: { points: [number, number][]; color: Color; depth: number; z: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    points.forEach(([x, y], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [points, z]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]}>
      <boxGeometry args={[0.96, 0.96, depth]} />
      <meshStandardMaterial color={color} roughness={0.7} />
    </instancedMesh>
  );
}

function Sheet() {
  const group = useRef<Group>(null);
  useFrame(({ clock, pointer }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.getElapsedTime();
    g.rotation.y = Math.sin(t * 0.6) * 0.45 + pointer.x * 0.3;
    g.rotation.x = -0.12 + pointer.y * -0.15;
    g.position.y = Math.sin(t * 1.4) * 0.35;
  });
  return (
    <group ref={group}>
      <Voxels points={outline} color={INK} depth={1.6} z={0} />
      <Voxels points={letters} color={PRIMARY} depth={2.2} z={0.3} />
      <Voxels points={paper} color={PAPER} depth={0.8} z={-0.2} />
    </group>
  );
}

export default function VoxelCv() {
  return (
    <Canvas
      orthographic
      camera={{ position: [0, 0, 40], zoom: 9.5 }}
      dpr={[1, 2]}
      gl={{ antialias: false, alpha: true, powerPreference: "low-power" }}
      aria-hidden
    >
      <ambientLight intensity={1.4} />
      <directionalLight position={[6, 10, 12]} intensity={2.2} />
      <Sheet />
    </Canvas>
  );
}
