"use client";

/**
 * A wait that says what is happening: the lines take turns, each with a short
 * fade, and the last one stays once it is reached. Plain status text, no AI.
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

const STEP_MS = 2600;

export function WorkingLine({ lines, className }: { lines: string[]; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (i >= lines.length - 1) return;
    const timer = setTimeout(() => setI((n) => n + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [i, lines.length]);
  const line = lines[Math.min(i, lines.length - 1)];
  return (
    <span role="status" aria-live="polite" className={className}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={line}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
          className="inline-block"
        >
          {line}
        </motion.span>
      </AnimatePresence>
      <span aria-hidden className="ms-1 inline-flex gap-0.5 align-middle">
        {[0, 1, 2].map((d) => (
          <motion.span
            key={d}
            className="inline-block size-1.5 bg-current"
            animate={{ opacity: [0.2, 1, 0.2] }}
            transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15 }}
          />
        ))}
      </span>
    </span>
  );
}
