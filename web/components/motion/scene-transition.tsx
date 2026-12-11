"use client";

/**
 * The "fade to black" between scenes (skill section 3):
 * press (80ms) -> black overlay in over 600ms, easeInCubic -> 150ms of black
 * while the route changes -> the new scene fades in over 400ms.
 * With reduced motion it is a short plain fade.
 */

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { prefersReducedMotion, wait } from "@/lib/motion";

type Phase = "idle" | "out" | "black" | "in";

interface SceneApi {
  go: (href: string) => Promise<void>;
  busy: boolean;
}

const SceneContext = createContext<SceneApi>({ go: async () => {}, busy: false });

export function useScene(): SceneApi {
  return useContext(SceneContext);
}

const PRESS_MS = 80;
const OUT_MS = 600;
const HOLD_MS = 150;
const IN_MS = 400;
const REDUCED_MS = 150;

export function SceneTransitionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const arrived = useRef<((path: string) => void) | null>(null);

  useEffect(() => {
    arrived.current?.(pathname);
  }, [pathname]);

  const go = useCallback(
    async (href: string) => {
      if (phase !== "idle") return;
      const target = new URL(href, window.location.href);
      if (target.pathname === window.location.pathname && !target.hash) {
        router.push(href);
        return;
      }
      const reduced = prefersReducedMotion();
      await wait(PRESS_MS);
      setPhase("out");
      await wait(reduced ? REDUCED_MS : OUT_MS);
      setPhase("black");
      const landed = new Promise<void>((resolve) => {
        arrived.current = (path) => {
          if (path === target.pathname) resolve();
        };
        setTimeout(resolve, 4000);
      });
      router.push(href);
      await Promise.all([landed, wait(HOLD_MS)]);
      arrived.current = null;
      window.scrollTo(0, 0);
      setPhase("in");
      await wait(reduced ? REDUCED_MS : IN_MS);
      setPhase("idle");
    },
    [phase, router],
  );

  const visible = phase === "out" || phase === "black";
  const reduced = typeof window !== "undefined" && prefersReducedMotion();
  const duration = reduced ? REDUCED_MS : phase === "out" ? OUT_MS : IN_MS;

  return (
    <SceneContext.Provider value={{ go, busy: phase !== "idle" }}>
      {children}
      <div
        aria-hidden
        data-testid="scene-overlay"
        className="fixed inset-0 z-[90] bg-ink"
        style={{
          opacity: visible ? 1 : 0,
          pointerEvents: phase === "idle" ? "none" : "auto",
          transition: `opacity ${duration}ms ${phase === "out" ? "var(--ease-in-cubic)" : "var(--ease-out-cubic)"}`,
        }}
      />
    </SceneContext.Provider>
  );
}
