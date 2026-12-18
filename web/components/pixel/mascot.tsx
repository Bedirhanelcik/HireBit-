"use client";

/**
 * The square-faced robot from the logo. Also the chatbot. It blinks, bobs,
 * and shows one of five moods.
 */

import { motion } from "motion/react";
import { useEffect, useState } from "react";

import { useT } from "@/lib/i18n/client";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type Mood = "normal" | "happy" | "thinking" | "worried" | "wink";

type Px = [number, number, number?, number?];

// The head: an 14x11 rounded square on a 16x16 grid, 1px outline.
const HEAD: Px[] = [
  [3, 3, 10, 1], [2, 4, 1, 1], [13, 4, 1, 1], [1, 5, 1, 7], [14, 5, 1, 7],
  [2, 12, 1, 1], [13, 12, 1, 1], [3, 13, 10, 1],
  // ears
  [0, 7, 1, 3], [15, 7, 1, 3],
];

const EYES: Record<Mood, { left: Px[]; right: Px[] }> = {
  normal: { left: [[5, 6, 1, 2]], right: [[10, 6, 1, 2]] },
  happy: { left: [[4, 7, 1, 1], [5, 6, 1, 1], [6, 7, 1, 1]], right: [[9, 7, 1, 1], [10, 6, 1, 1], [11, 7, 1, 1]] },
  thinking: { left: [[6, 5, 1, 2]], right: [[11, 5, 1, 2]] },
  worried: { left: [[4, 6, 1, 1], [5, 7, 1, 1]], right: [[11, 6, 1, 1], [10, 7, 1, 1]] },
  wink: { left: [[5, 6, 1, 2]], right: [[9, 7, 3, 1]] },
};

const MOUTH: Record<Mood, Px[]> = {
  normal: [[6, 10, 4, 1]],
  happy: [[5, 9, 1, 1], [6, 10, 4, 1], [10, 9, 1, 1]],
  thinking: [[8, 10, 2, 1]],
  worried: [[5, 11, 1, 1], [6, 10, 1, 1], [7, 10, 2, 1], [9, 10, 1, 1], [10, 11, 1, 1]],
  wink: [[5, 9, 1, 1], [6, 10, 4, 1], [10, 9, 1, 1]],
};

// Little lines around the head, as in the reference.
const SPARKS: Px[] = [[1, 0, 1, 2], [3, 1, 1, 1], [14, 0, 1, 2], [12, 1, 1, 1]];

function Pixels({ cells, className }: { cells: Px[]; className?: string }) {
  return (
    <>
      {cells.map(([x, y, w = 1, h = 1]) => (
        <rect key={`${x}-${y}-${w}-${h}`} x={x} y={y} width={w} height={h} className={className} />
      ))}
    </>
  );
}

export function Mascot({
  mood = "normal",
  size = 96,
  sparks = false,
  idle = true,
  className,
  label,
}: {
  mood?: Mood;
  size?: number;
  sparks?: boolean;
  idle?: boolean;
  className?: string;
  label?: string;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (reduced || !idle) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 140);
        schedule();
      }, 2800 + Math.random() * 2500);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [reduced, idle]);

  const eyes = EYES[mood];
  return (
    <motion.svg
      viewBox="-1 -1 18 17"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label ?? t("mascot.label")}
      aria-hidden={label === "" ? true : undefined}
      className={cn("text-ink", className)}
      animate={idle && !reduced ? { y: [0, -3, 0] } : undefined}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
    >
      <rect x={2} y={4} width={12} height={9} className="fill-paper" />
      <g className="fill-current">
        <Pixels cells={HEAD} />
        <Pixels cells={MOUTH[mood]} />
      </g>
      <g
        className="fill-primary"
        style={{ transform: blink ? "scaleY(0.2)" : "none", transformOrigin: "8px 7px", transition: "transform 60ms" }}
      >
        <Pixels cells={eyes.left} />
        <Pixels cells={eyes.right} />
      </g>
      {sparks ? <Pixels cells={SPARKS} className="fill-primary" /> : null}
      {mood === "thinking" ? <Pixels cells={[[13, 1], [15, 0]]} className="fill-current" /> : null}
    </motion.svg>
  );
}
