"use client";

/**
 * The simulation's chatbot (skill section 7). The mascot springs in from the
 * corner; each message waits behind "yazıyor…" for 600-1200ms and then types
 * at about 25ms a character. A click finishes the current message. Messages
 * are rule-based (plan 4.3): no model is called for them.
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { PixelDialog } from "@/components/ats/pixel-dialog";
import { Mascot, type Mood } from "@/components/pixel/mascot";
import { PixelCard } from "@/components/pixel/pixel-card";
import { useT } from "@/lib/i18n/client";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";

export interface ChatLine {
  text: string;
  mood?: Mood;
}

const CHAR_MS = 25;

function useScript(lines: ChatLine[], reduced: boolean) {
  const [done, setDone] = useState(0);
  const [typed, setTyped] = useState(0);
  const [typing, setTyping] = useState(false);
  const skip = useRef<() => void>(() => {});
  // Lines only ever get appended, so the effect keys on the count; the array
  // itself may be a new object on every render.
  const latest = useRef(lines);
  useEffect(() => {
    latest.current = lines;
  });
  const count = lines.length;

  useEffect(() => {
    if (done >= count) return;
    const text = latest.current[done].text;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = () => {
      if (cancelled) return;
      cancelled = true;
      clearTimeout(timer);
      setTyping(false);
      setTyped(0);
      setDone((d) => d + 1);
    };
    skip.current = finish;
    if (reduced) {
      timer = setTimeout(finish, 250);
      return () => clearTimeout(timer);
    }
    timer = setTimeout(() => {
      setTyping(true);
      let count = 0;
      const type = () => {
        if (cancelled) return;
        count += 1;
        setTyped(count);
        if (count % 3 === 0) playSound("type");
        if (count >= text.length) timer = setTimeout(finish, 250);
        else timer = setTimeout(type, CHAR_MS);
      };
      type();
    }, 600 + Math.random() * 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [done, count, reduced]);

  return { done, typed, typing, skip: () => skip.current() };
}

export function Chatbot({
  open,
  lines,
  onClose,
  actions,
  waiting = false,
  label,
}: {
  open: boolean;
  lines: ChatLine[];
  onClose: () => void;
  /** Shown once every line has been said. */
  actions?: React.ReactNode;
  /** Keeps the typing dots going after the last line, while work continues. */
  waiting?: boolean;
  label?: string;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const { done, typed, typing, skip } = useScript(lines, reduced);
  const finished = done >= lines.length;
  const mood: Mood = (lines[Math.min(done, lines.length - 1)]?.mood ?? "normal") as Mood;

  return (
    <PixelDialog open={open} onClose={onClose} placement="corner" label={label ?? t("bot.title")}>
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 80, scale: 0.8 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reduced ? { duration: 0.15 } : { type: "spring", stiffness: 380, damping: 18 }}
        className="flex items-end gap-3"
        onClick={() => !finished && skip()}
      >
        <div className="shrink-0 cv-paper rounded-sm bg-snow p-1">
          <Mascot mood={finished && waiting ? "thinking" : mood} size={72} />
        </div>
        <PixelCard frame="glow" className="min-w-0 flex-1" innerClassName="bg-night-2 p-4 text-paper">
          <ol aria-live="polite" className="max-h-[50dvh] space-y-2 overflow-y-auto">
            {lines.slice(0, done).map((line, i) => (
              <li key={i}>{line.text}</li>
            ))}
            {!finished ? (
              <li aria-hidden={!typing}>
                {typing ? lines[done].text.slice(0, typed) : <TypingDots />}
              </li>
            ) : waiting ? (
              <li aria-label={t("common.typing")}>
                <TypingDots />
              </li>
            ) : null}
          </ol>
          <AnimatePresence>
            {finished && !waiting && actions ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4 flex flex-wrap gap-3"
              >
                {actions}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </PixelCard>
      </motion.div>
    </PixelDialog>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex gap-1.5 py-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-2 bg-primary-glow"
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}
