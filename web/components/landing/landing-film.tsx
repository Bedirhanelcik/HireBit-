"use client";

/**
 * The landing "film": a looping, code-drawn story of one candidate. They tell
 * the mascot what they want, the CV writes itself, the template and the
 * language change, every template streams past, and the application goes
 * through ATS and interview to an offer. It ends on the logo with a way in.
 *
 * Each scene lasts as long as its chat line takes to type, so the bubbles
 * never cut each other off. It plays only while on screen and pauses when the
 * tab is hidden. With reduced motion it shows one still frame.
 */

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

import { AtsRing } from "@/components/ats/ats-ring";
import { MiniCv } from "@/components/cv/mini-cv";
import { Wordmark } from "@/components/landing/logo";
import { Mascot } from "@/components/pixel/mascot";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useLocale, useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import { RESUME_LANGUAGES, TEMPLATES, templateName } from "@/lib/cv/templates";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Scene =
  | "ask"
  | "reply"
  | "write"
  | "askTemplate"
  | "templates"
  | "askLanguage"
  | "languages"
  | "translated"
  | "stream"
  | "apply"
  | "end";

const TYPE_MS = 34;
const DOTS_MS = 650;
const CYCLE = ["kurumsal", "zaman", "girisim"];
const CHOSEN = "girisim";

function timeline(t: (key: MessageKey) => string): [Scene, number][] {
  const typing = (key: MessageKey) => t(key).length * TYPE_MS + 800;
  return [
    ["ask", typing("film.user1")],
    ["reply", DOTS_MS + 1300],
    ["write", 3400],
    ["askTemplate", typing("film.user2")],
    ["templates", DOTS_MS + CYCLE.length * 850 + 700],
    ["askLanguage", typing("film.user3")],
    ["languages", DOTS_MS + 1700],
    ["translated", 2600],
    ["stream", 6200],
    ["apply", 7200],
    ["end", 10000],
  ];
}

function Typed({ text, delay = 0 }: { text: string; delay?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      timer = setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), TYPE_MS);
    }, delay);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [text, delay]);
  return (
    <>
      {text.slice(0, shown)}
      {shown < text.length ? <span className="animate-pulse">▌</span> : null}
    </>
  );
}

function Dots() {
  return (
    <span className="inline-flex gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 bg-primary"
          animate={{ opacity: [0.25, 1, 0.25] }}
          transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}

/** The bot "types" for a moment before its line appears. */
function BotLine({ text }: { text: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), DOTS_MS);
    return () => clearTimeout(timer);
  }, []);
  return ready ? <>{text}</> : <Dots />;
}

function Bubble({ from, children }: { from: "user" | "bot"; children: React.ReactNode }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -14 }}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      className={cn("flex items-end gap-2", from === "user" && "justify-end")}
    >
      {from === "bot" ? <Mascot size={28} idle={false} label="" mood="happy" /> : null}
      <p
        className={cn(
          "max-w-[85%] border-[3px] border-ink px-2.5 py-1.5 text-xs leading-snug sm:px-3 sm:py-2 sm:text-sm",
          from === "bot" ? "bg-primary-soft text-ink" : "bg-ink text-paper",
        )}
      >
        {children}
      </p>
    </motion.div>
  );
}

export function LandingFilm() {
  const t = useT();
  const reduced = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const scenes = useMemo(() => timeline(t), [t]);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(node);
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const playing = !reduced && visible && !hidden;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (index + 1 >= scenes.length) {
        setRun((n) => n + 1);
        setIndex(0);
      } else setIndex(index + 1);
    }, scenes[index][1]);
    return () => clearTimeout(timer);
  }, [index, playing, scenes]);

  const order = scenes.map(([scene]) => scene);
  const scene: Scene = reduced ? "translated" : scenes[index][0];
  const after = (other: Scene) => order.indexOf(scene) >= order.indexOf(other);
  // The candidate's CV starts in Turkish and is switched to English, in both site languages.
  const sourceLanguage = "tr";
  const targetLanguage = "en";
  const cvLanguage = after("translated") ? targetLanguage : sourceLanguage;
  const templateId = after("templates") ? CHOSEN : "klasik";
  const studio = !after("stream");

  const total = scenes.reduce((sum, [, ms]) => sum + ms, 0);
  const startAt = scenes.slice(0, index).reduce((sum, [, ms]) => sum + ms, 0);

  const bubbles: { key: string; from: "user" | "bot"; node: React.ReactNode }[] = [];
  bubbles.push({ key: "u1", from: "user", node: <Typed text={t("film.user1")} /> });
  if (after("reply")) bubbles.push({ key: "b1", from: "bot", node: <BotLine text={t("film.bot1")} /> });
  if (after("askTemplate")) bubbles.push({ key: "u2", from: "user", node: <Typed text={t("film.user2")} /> });
  if (after("templates")) bubbles.push({ key: "b2", from: "bot", node: <BotLine text={t("film.bot2")} /> });
  if (after("askLanguage")) bubbles.push({ key: "u3", from: "user", node: <Typed text={t("film.user3")} /> });
  if (after("languages")) bubbles.push({ key: "b3", from: "bot", node: <BotLine text={t("film.bot3")} /> });

  const restart = () => {
    setIndex(0);
    setRun((n) => n + 1);
  };

  return (
    <div ref={frame} role="region" aria-label={t("film.region")} className="relative mx-auto max-w-[60rem]">
      <div className="px-clip border-[3px] border-ink bg-ink p-[3px]">
        <div className="flex items-center justify-between bg-ink px-3 py-1.5 text-snow">
          <span aria-hidden className="flex gap-1.5">
            <span className="size-2.5 bg-score-low" />
            <span className="size-2.5 bg-score-mid" />
            <span className="size-2.5 bg-score-high" />
          </span>
          <Wordmark className="font-pixel text-sm text-snow" />
          {reduced ? (
            <span className="w-12" />
          ) : (
            <button
              type="button"
              onClick={restart}
              aria-label={t("film.replay")}
              title={t("film.replay")}
              className="flex items-center gap-1 font-pixel text-base text-snow hover:text-primary-glow"
            >
              <PixelIcon name="play" size={12} /> {t("film.replay")}
            </button>
          )}
        </div>
        <div className="bg-grid relative aspect-[3/4] overflow-hidden sm:aspect-[16/9]">
          <AnimatePresence mode="wait">
            {studio ? (
              <motion.div
                key={`studio-${run}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, x: -60 }}
                transition={{ duration: 0.45 }}
                className="absolute inset-0 grid grid-cols-1 grid-rows-[minmax(0,1fr)_9rem] gap-3 p-3 sm:grid-cols-[1fr_1.05fr] sm:grid-rows-1 sm:gap-4 sm:p-6"
              >
                <div className="flex min-h-0 flex-col justify-end gap-2 overflow-hidden max-sm:order-2 sm:gap-3">
                  <AnimatePresence initial={false} mode="popLayout">
                    {bubbles.slice(-4).map((bubble) => (
                      <Bubble key={bubble.key} from={bubble.from}>
                        {bubble.node}
                      </Bubble>
                    ))}
                  </AnimatePresence>
                </div>

                <div className="relative flex min-h-0 items-center justify-center max-sm:origin-center max-sm:scale-[0.6]">
                  {after("write") ? (
                    <motion.div initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="relative [perspective:1200px]">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={`${scene === "templates" ? "cycle" : templateId}-${cvLanguage}`}
                          initial={{ rotateY: 80, opacity: 0 }}
                          animate={{ rotateY: 0, opacity: 1 }}
                          exit={{ rotateY: -80, opacity: 0 }}
                          transition={{ duration: 0.32 }}
                          className="shadow-[6px_6px_0_0_var(--color-ink)]"
                        >
                          {scene === "templates" ? (
                            <TemplateCycle language={cvLanguage} />
                          ) : (
                            <MiniCv templateId={templateId} language={cvLanguage} scale={0.56} />
                          )}
                        </motion.div>
                      </AnimatePresence>
                      {scene === "write" ? (
                        <>
                          <motion.div
                            aria-hidden
                            initial={{ scaleY: 1 }}
                            animate={{ scaleY: 0 }}
                            transition={{ duration: 2.8, ease: "linear", delay: 0.2 }}
                            className="cv-paper absolute inset-x-0 bottom-0 top-[18%] origin-bottom bg-white"
                          />
                          <motion.div
                            aria-hidden
                            initial={{ top: "18%" }}
                            animate={{ top: "100%" }}
                            transition={{ duration: 2.8, ease: "linear", delay: 0.2 }}
                            className="absolute inset-x-0 h-[3px] bg-primary"
                          />
                        </>
                      ) : null}
                    </motion.div>
                  ) : (
                    <Mascot size={110} mood="thinking" label="" />
                  )}

                  {scene === "languages" ? (
                    <motion.ul
                      aria-hidden
                      initial={{ opacity: 0, scale: 0.85, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{ delay: DOTS_MS / 1000, type: "spring", stiffness: 380, damping: 24 }}
                      className="absolute right-0 top-1/2 grid -translate-y-1/2 grid-cols-3 gap-1 border-[3px] border-ink bg-paper p-2 text-xs shadow-[4px_4px_0_0_var(--color-ink)]"
                    >
                      {RESUME_LANGUAGES.map((language) => (
                        <motion.li
                          key={language.code}
                          animate={language.code === targetLanguage ? { scale: [1, 1.18, 1] } : undefined}
                          transition={{ delay: DOTS_MS / 1000 + 0.9, duration: 0.45 }}
                          className={cn("px-1.5 py-0.5", language.code === targetLanguage && "bg-primary text-snow")}
                        >
                          {language.name}
                        </motion.li>
                      ))}
                    </motion.ul>
                  ) : null}
                </div>
              </motion.div>
            ) : scene === "stream" ? (
              <TemplateStream key="stream" language={targetLanguage} />
            ) : scene === "apply" ? (
              <ApplyFlow key="apply" />
            ) : (
              <EndCard key="end" onReplay={restart} />
            )}
          </AnimatePresence>

          {reduced ? null : (
            <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-ink/10">
              <motion.div
                key={`${run}-${index}-${playing}`}
                className="h-full origin-left bg-primary"
                initial={{ scaleX: startAt / total }}
                animate={{ scaleX: playing ? (startAt + scenes[index][1]) / total : startAt / total }}
                transition={{ duration: playing ? scenes[index][1] / 1000 : 0, ease: "linear" }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TemplateCycle({ language }: { language: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const first = setTimeout(() => setI(1), DOTS_MS + 850);
    const second = setTimeout(() => setI(2), DOTS_MS + 1700);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, []);
  return (
    <AnimatePresence mode="wait">
      <motion.div key={CYCLE[i]} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2 }}>
        <MiniCv templateId={CYCLE[i]} language={language} scale={0.56} />
      </motion.div>
    </AnimatePresence>
  );
}

/** Every template streams right to left under a caption, then the strip eases out. */
function TemplateStream({ language }: { language: string }) {
  const t = useT();
  const locale = useLocale();
  const card = 168;
  const gap = 24;
  // From the first card centred to the last card centred.
  const travel = (TEMPLATES.length - 1) * (card + gap);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 flex flex-col justify-center gap-5 overflow-hidden py-6"
    >
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="px-6 text-center"
      >
        <p className="font-pixel text-2xl sm:text-[2rem]">
          <span className="bg-primary px-2 text-snow">{t("film.pick", { n: TEMPLATES.length })}</span>
        </p>
        <p className="mt-2 hidden text-base text-ink sm:block">{t("film.pickSub")}</p>
      </motion.div>
      <motion.div
        aria-hidden
        className="flex shrink-0 items-start"
        style={{ gap, paddingLeft: "50%" }}
        initial={{ x: -card / 2 }}
        animate={{ x: -card / 2 - travel }}
        transition={{ duration: 5.8, ease: [0.45, 0, 0.55, 1] }}
      >
        {TEMPLATES.map((template) => (
          <div key={template.id} className="flex shrink-0 flex-col items-center gap-2" style={{ width: card }}>
            <div className="border-2 border-ink shadow-[3px_3px_0_0_var(--color-ink)]">
              <MiniCv templateId={template.id} language={language} scale={card / 600} />
            </div>
            <p className="w-full truncate text-center font-pixel text-base">{templateName(template, locale)}</p>
          </div>
        ))}
      </motion.div>
    </motion.div>
  );
}

/** Pixel confetti: squares flying out from the centre. */
function Confetti({ delay }: { delay: number }) {
  const pieces = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * Math.PI * 2 + (i % 2) * 0.2;
    const reach = 120 + (i % 5) * 34;
    return { i, x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.7 };
  });
  const colours = ["bg-primary-glow", "bg-score-high", "bg-score-mid", "bg-snow"];
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      {pieces.map((p) => (
        <motion.span
          key={p.i}
          className={cn("absolute size-2.5", colours[p.i % colours.length])}
          initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 60], opacity: [0, 1, 0], scale: 1, rotate: 180 }}
          transition={{ delay, duration: 1.4, ease: "easeOut" }}
        />
      ))}
    </span>
  );
}

function ApplyFlow() {
  const t = useT();
  const steps: { key: string; label: string; at: number; icon: React.ReactNode }[] = [
    { key: "apply", label: t("film.apply"), at: 0.4, icon: <PixelIcon name="cv" size={34} /> },
    { key: "ats", label: t("film.ats"), at: 1.4, icon: <AtsRing score={87} size={46} stroke={5} delay={1400} label={t("film.ats")} /> },
    { key: "interview", label: t("film.interview"), at: 2.5, icon: <Mascot size={40} idle={false} mood="happy" label="" /> },
  ];
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="scene-dark absolute inset-0 flex flex-col items-center justify-center gap-12 overflow-hidden p-4 sm:p-6"
    >
      <ol className="flex items-start">
        {steps.map((step, i) => (
          <li key={step.key} className="flex items-start">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: step.at, type: "spring", stiffness: 420, damping: 22 }}
              className="flex w-[4.5rem] flex-col items-center gap-2 text-center sm:w-32"
            >
              <span className="relative grid size-14 place-items-center border-[3px] border-primary-glow bg-night-2 text-paper sm:size-20">
                {step.icon}
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: step.at + 0.6, type: "spring", stiffness: 600, damping: 18 }}
                  className="absolute -right-2.5 -top-2.5 grid size-6 place-items-center bg-score-high text-coal"
                >
                  <PixelIcon name="check" size={14} />
                </motion.span>
              </span>
              <span className="font-pixel text-sm leading-tight sm:text-base">{step.label}</span>
            </motion.div>
            {i < steps.length - 1 ? (
              <span aria-hidden className="mt-7 h-[3px] w-3 bg-night-line sm:mt-10 sm:w-14">
                <motion.span
                  className="block h-full origin-left bg-primary-glow"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: step.at + 0.5, duration: 0.45 }}
                />
              </span>
            ) : null}
          </li>
        ))}
      </ol>

      <div className="relative">
        <motion.div
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 3.5, type: "spring", stiffness: 260, damping: 22 }}
          className="cv-paper w-[min(22rem,72vw)] border-[3px] border-ink bg-white p-4 text-ink shadow-[6px_6px_0_0_var(--color-primary-glow)]"
        >
          <p className="font-pixel text-base uppercase tracking-widest text-primary">{t("film.offerLetter")}</p>
          <p className="mt-1 font-bold">{t("film.name")} · {t("film.role")}</p>
          <p className="mt-1 text-sm text-ink">{t("film.offerBody")}</p>
          <span aria-hidden className="mt-3 block h-1 w-2/3 bg-ink/10" />
          <span aria-hidden className="mt-1.5 block h-1 w-1/2 bg-ink/10" />
        </motion.div>
        <motion.p
          initial={{ opacity: 0, scale: 2.4, rotate: -24 }}
          animate={{ opacity: 1, scale: 1, rotate: -8 }}
          transition={{ delay: 4.3, type: "spring", stiffness: 520, damping: 16 }}
          className="absolute -right-3 -top-7 border-4 border-score-high bg-night px-3 py-1 font-pixel text-2xl text-score-high sm:-right-14 sm:text-[2.5rem]"
        >
          {t("film.offer")}
        </motion.p>
        <Confetti delay={4.4} />
      </div>
    </motion.div>
  );
}

// Spread over the frame but kept off the middle, where they read as specks on the wordmark.
const STARS = Array.from({ length: 34 }, (_, i) => ({
  i,
  left: (i * 37) % 100,
  top: (i * 53) % 100,
  delay: (i % 7) * 0.35,
})).filter((star) => star.left < 18 || star.left > 82 || star.top < 12 || star.top > 88);

/** The closing card: logo, the wordmark letter by letter, the tagline, a way in. */
function EndCard({ onReplay }: { onReplay: () => void }) {
  const t = useT();
  const letters = "HireBit".split("");
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="scene-dark absolute inset-0 flex flex-col items-center justify-center gap-5 overflow-hidden px-6 pb-4 pt-12 text-center"
    >
      {STARS.map((star) => (
        <motion.span
          key={star.i}
          aria-hidden
          className="absolute size-1 bg-primary-glow"
          style={{ left: `${star.left}%`, top: `${star.top}%` }}
          animate={{ opacity: [0, 0.8, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, delay: star.delay }}
        />
      ))}
      <motion.div
        initial={{ scale: 0, rotate: -12 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 16 }}
        className="relative"
      >
        <motion.span
          aria-hidden
          className="absolute inset-0 border-4 border-primary-glow"
          initial={{ scale: 1, opacity: 0.9 }}
          animate={{ scale: 1.9, opacity: 0 }}
          transition={{ delay: 0.3, duration: 1.1, ease: "easeOut" }}
        />
        <Image src="/brand/logo.png" alt="" width={104} height={104} className="size-20 [image-rendering:pixelated] sm:size-[104px]" />
      </motion.div>
      <p className="mt-3 flex justify-center font-pixel text-5xl leading-none sm:text-7xl" aria-label="HireBit">
        {letters.map((letter, i) => (
          <motion.span
            key={i}
            aria-hidden
            initial={{ y: -50, opacity: 0 }}
            animate={{ y: 0, opacity: 1, color: i >= 4 ? ["#a78bfa", "#ffffff", "#a78bfa"] : ["#fafaf7", "#c4b5fd", "#fafaf7"] }}
            transition={{
              y: { delay: 0.5 + i * 0.08, type: "spring", stiffness: 520, damping: 18 },
              opacity: { delay: 0.5 + i * 0.08, duration: 0.1 },
              color: { delay: 1.6 + i * 0.07, duration: 0.5 },
            }}
          >
            {letter}
          </motion.span>
        ))}
      </p>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.9 }} className="min-h-14 max-w-md text-base text-snow sm:text-lg">
        <Typed text={t("film.tagline")} delay={1900} />
      </motion.p>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 3.4, type: "spring", stiffness: 380, damping: 24 }}
        className="flex flex-wrap items-center justify-center gap-4"
      >
        <PixelButton href="/cv-olustur" variant="darkPrimary" icon="play">
          {t("film.cta")}
        </PixelButton>
        <PixelButton variant="dark" onClick={onReplay}>
          {t("film.replay")}
        </PixelButton>
      </motion.div>
    </motion.div>
  );
}
