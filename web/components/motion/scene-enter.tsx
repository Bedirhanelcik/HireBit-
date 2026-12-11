"use client";

/** Content of a new scene rises in, one child every 60ms. */

import { motion } from "motion/react";
import { Children } from "react";

import { useReducedMotion } from "@/lib/motion";

export function SceneEnter({
  children,
  className,
  delay = 0,
  itemClassName,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  itemClassName?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <div className={className}>
      {Children.toArray(children).map((child, index) => (
        <motion.div
          key={index}
          className={itemClassName}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0.15 : 0.4,
            ease: [0.33, 1, 0.68, 1],
            delay: reduced ? 0 : delay + index * 0.06,
          }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
