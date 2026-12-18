"use client";

/**
 * The simulation's title screen, game style: first only the title, typed
 * letter by letter with a blip, in the middle of the screen. Then it shrinks
 * and rises, the question types out below it and the choices pop in, one by
 * one, with room between them. A click or any key skips straight to the menu.
 */

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Mascot } from "@/components/pixel/mascot";
import { useT } from "@/lib/i18n/client";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";

const LETTER_MS = 70;

function useTyping(text: string, run: boolean, speed: number, sound: boolean) {
  const [shown, setShown] = useState(0);
  const count = useRef(0);
  useEffect(() => {
    if (!run) return;
    const timer = setInterval(() => {
      if (count.current >= text.length) {
        clearInterval(timer);
        return;
      }
      if (sound && text[count.current] !== " ") playSound("type");
      count.current += 1;
      setShown(count.current);
    }, speed);
    return () => clearInterval(timer);
  }, [text, run, speed, sound]);
  const finish = useCallback(() => {
    count.current = text.length;
    setShown(text.length);
  }, [text]);
  return { shown, done: shown >= text.length, finish };
}

export function AtsIntro({ question, children }: { question: string; children: React.ReactNode }) {
  const t = useT();
  const reduced = useReducedMotion();
  const title = t("ats.title");
  const [stage, setStage] = useState<"title" | "menu">(reduced ? "menu" : "title");
  const heading = useTyping(title, stage === "title" && !reduced, LETTER_MS, true);
  const line = useTyping(question, stage === "menu" && !reduced, 28, false);

  const finishHeading = heading.finish;
  const skip = useCallback(() => {
    if (stage === "menu") return;
    finishHeading();
    setStage("menu");
  }, [stage, finishHeading]);

  useEffect(() => {
    if (stage !== "title" || !heading.done) return;
    const timer = setTimeout(() => {
      playSound("whoosh");
      setStage("menu");
    }, 650);
    return () => clearTimeout(timer);
  }, [stage, heading.done]);

  useEffect(() => {
    if (stage !== "title") return;
    const onKey = () => skip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, skip]);

  // `reduced` is only known after hydration, so the stage can start at
  // "title" with typing then switched off: reduced motion is always the menu.
  const menu = stage === "menu" || reduced;
  const shownTitle = reduced || menu ? title : title.slice(0, heading.shown);
  const shownQuestion = reduced ? question : question.slice(0, line.shown);

  return (
    <div
      className="flex min-h-[calc(100dvh-7rem)] flex-col items-center justify-center px-4 pb-16 text-center"
      onClick={menu ? undefined : skip}
    >
      <motion.div layout transition={{ type: "spring", stiffness: 170, damping: 24 }} className="flex flex-col items-center gap-6">
        <motion.div
          initial={reduced ? false : { y: -120, opacity: 0 }}
          animate={{ y: 0, opacity: 1, scale: menu ? 1 : 1.2 }}
          transition={{ type: "spring", stiffness: 260, damping: 18 }}
          className="cv-paper rounded-sm bg-snow p-2"
        >
          <Mascot mood={menu ? "happy" : "wink"} size={104} />
        </motion.div>
        <motion.h1
          aria-label={title}
          animate={{ scale: menu ? 1 : 1.45 }}
          transition={{ type: "spring", stiffness: 170, damping: 22 }}
          className="min-h-[1.2em] text-4xl font-bold sm:text-6xl"
        >
          <span aria-hidden className="whitespace-nowrap">
            {shownTitle}
            {!menu && !heading.done ? <span className="animate-pulse text-primary-glow">_</span> : null}
          </span>
        </motion.h1>
      </motion.div>

      <AnimatePresence>
        {menu ? (
          <motion.div
            layout
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: reduced ? 0 : 0.15 }}
            className="mt-12 flex flex-col items-center gap-10"
          >
            <p className="min-h-8 text-lg text-muted-dark sm:text-xl">
              <span className="sr-only">{question}</span>
              <span aria-hidden>{shownQuestion}</span>
            </p>
            <motion.div
              initial="hidden"
              animate={reduced || line.done ? "shown" : "hidden"}
              variants={{ hidden: {}, shown: { transition: { staggerChildren: 0.12 } } }}
              className="flex flex-col items-center gap-5 sm:flex-row sm:gap-7"
            >
              {children}
            </motion.div>
          </motion.div>
        ) : (
          <motion.p
            key="skip"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.7 }}
            exit={{ opacity: 0 }}
            transition={{ delay: 0.8 }}
            className="mt-16 font-pixel text-sm text-muted-dark"
          >
            ▶ {t("ats.skipIntro")}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Wraps a menu choice so it pops in after the question has typed out. */
export function IntroChoice({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 16, scale: 0.9 },
        shown: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 480, damping: 22 } },
      }}
      onAnimationStart={(definition) => definition === "shown" && playSound("hover")}
    >
      {children}
    </motion.div>
  );
}
