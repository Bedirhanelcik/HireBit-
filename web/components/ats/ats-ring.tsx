"use client";

/**
 * The ATS ring (skill section 5): fills from 0 over 1200ms (easeOutQuart),
 * the number counts up with it, and the colour slides from red through
 * yellow to green as it fills. At 80+ it flashes once and dings.
 */

import { useEffect, useRef, useState } from "react";

import { scoreHue } from "@/lib/ats/labels";
import { useLocale } from "@/lib/i18n/client";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

const DURATION = 1200;
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

export function AtsRing({
  score,
  size = 88,
  stroke = 9,
  delay = 0,
  sound = false,
  className,
  label = "ATS",
}: {
  score: number;
  size?: number;
  stroke?: number;
  delay?: number;
  sound?: boolean;
  className?: string;
  label?: string;
}) {
  const locale = useLocale();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? score : 0);
  const [flash, setFlash] = useState(false);
  const frame = useRef(0);

  useEffect(() => {
    if (reduced) {
      frame.current = requestAnimationFrame(() => setShown(score));
      return () => cancelAnimationFrame(frame.current);
    }
    let start = 0;
    const timer = setTimeout(() => {
      const step = (now: number) => {
        start ||= now;
        const t = Math.min(1, (now - start) / DURATION);
        setShown(Math.round(easeOutQuart(t) * score));
        if (t < 1) frame.current = requestAnimationFrame(step);
        else if (score >= 80) {
          setFlash(true);
          if (sound) playSound("ding");
          setTimeout(() => setFlash(false), 500);
        }
      };
      frame.current = requestAnimationFrame(step);
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame.current);
    };
  }, [score, delay, reduced, sound]);

  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const color = `hsl(${scoreHue(shown)} 85% 52%)`;

  return (
    <div
      role="img"
      aria-label={locale === "tr" ? `${label}: 100 üzerinden ${score}` : `${label}: ${score} out of 100`}
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-night-line" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="butt"
          stroke={color}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - shown / 100)}
        />
      </svg>
      <span
        aria-hidden
        className="absolute font-pixel font-bold tabular-nums"
        style={{ fontSize: size * 0.3, color }}
      >
        {shown}
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-full border-4 border-score-high transition-[opacity,transform] duration-500"
        style={{ opacity: flash ? 1 : 0, transform: flash ? "scale(1.15)" : "scale(0.9)" }}
      />
    </div>
  );
}
