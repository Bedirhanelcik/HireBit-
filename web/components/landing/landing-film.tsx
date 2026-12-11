"use client";

/**
 * The landing "film": a looping, code-drawn story of one candidate. They tell
 * the mascot what they want, the CV writes itself, the template and the
 * language change, the templates stream past, and the application goes
 * through ATS and interview to an offer. Then the logo, and it starts over.
 *
 * It plays only while on screen. With reduced motion it shows one still frame.
 */

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { AtsRing } from "@/components/ats/ats-ring";
import { MiniCv } from "@/components/cv/mini-cv";
import { Mascot } from "@/components/pixel/mascot";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useLocale, useT } from "@/lib/i18n/client";
import { RESUME_LANGUAGES, TEMPLATES } from "@/lib/cv/templates";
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
  | "logo";

const TIMELINE: [Scene, number][] = [
  ["ask", 2600],
  ["reply", 2000],
  ["write", 3600],
  ["askTemplate", 2200],
  ["templates", 3000],
  ["askLanguage", 2000],
  ["languages", 1800],
  ["translated", 2000],
  ["stream", 5200],
  ["apply", 5600],
  ["logo", 3400],
];

const ORDER = TIMELINE.map(([scene]) => scene);
const after = (scene: Scene, other: Scene) => ORDER.indexOf(scene) >= ORDER.indexOf(other);

function Typed({ text, speed = 28 }: { text: string; speed?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), speed);
    return () => clearInterval(timer);
  }, [text, speed]);
  return (
    <>
      {text.slice(0, shown)}
      {shown < text.length ? <span className="animate-pulse">▌</span> : null}
    </>
  );
}

function Bubble({ from, children }: { from: "user" | "bot"; children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={cn("flex items-start gap-2", from === "user" && "justify-end")}
    >
      {from === "bot" ? <Mascot size={34} idle={false} label="" mood="happy" /> : null}
      <p
        className={cn(
          "max-w-[85%] border-[3px] border-ink px-3 py-2 text-sm",
          from === "bot" ? "bg-primary-soft" : "bg-ink text-paper",
        )}
      >
        {children}
      </p>
    </motion.div>
  );
}

/** A tiny pixel portrait for the CV in the film. */
function Avatar() {
  const rows = ["..####..", ".######.", ".#.##.#.", ".######.", "..#..#..", "..####..", ".######.", "########"];
  return (
    <svg viewBox="0 0 8 8" className="size-14 border-2 border-ink bg-primary-soft" shapeRendering="crispEdges" aria-hidden>
      {rows.flatMap((row, y) =>
        [...row].map((c, x) => (c === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} className="fill-primary-deep" /> : null)),
      )}
    </svg>
  );
}

export function LandingFilm() {
  const t = useT();
  const locale = useLocale();
  const reduced = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced || !visible) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % TIMELINE.length), TIMELINE[index][1]);
    return () => clearTimeout(timer);
  }, [index, visible, reduced, run]);

  const scene: Scene = reduced ? "translated" : TIMELINE[index][0];
  const cvLanguage = after(scene, "translated") ? "en" : locale;
  const templateId =
    after(scene, "templates") ? "mor" : "klasik";
  const chatScenes = !after(scene, "stream");

  return (
    <div ref={frame} className="relative">
      <div className="px-clip border-[3px] border-ink bg-ink p-[3px]">
        <div className="flex items-center justify-between bg-ink px-3 py-1.5 text-paper">
          <span className="font-pixel text-sm">CV.AI</span>
          <span aria-hidden className="flex gap-1.5">
            <span className="size-2.5 bg-score-low" />
            <span className="size-2.5 bg-score-mid" />
            <span className="size-2.5 bg-score-high" />
          </span>
        </div>
        <div
          aria-label={t("film.title")}
          role="img"
          className="bg-grid relative aspect-[16/10] overflow-hidden sm:aspect-[16/9]"
        >
          <AnimatePresence mode="wait">
            {chatScenes ? (
              <motion.div
                key="studio"
                exit={{ opacity: 0, x: -60 }}
                transition={{ duration: 0.5 }}
                className="absolute inset-0 grid grid-cols-1 gap-4 p-4 sm:grid-cols-[1fr_1.1fr] sm:p-6"
              >
                <div className="hidden flex-col justify-end gap-3 sm:flex">
                  <Bubble from="user">
                    <Typed text={t("film.user1")} />
                  </Bubble>
                  {after(scene, "reply") ? <Bubble from="bot">{t("film.bot1")}</Bubble> : null}
                  {after(scene, "askTemplate") ? (
                    <Bubble from="user">
                      <Typed text={t("film.user2")} />
                    </Bubble>
                  ) : null}
                  {after(scene, "templates") ? <Bubble from="bot">{t("film.bot2")}</Bubble> : null}
                  {after(scene, "askLanguage") ? (
                    <Bubble from="user">
                      <Typed text={t("film.user3")} />
                    </Bubble>
                  ) : null}
                  {after(scene, "translated") ? <Bubble from="bot">{t("film.bot3")}</Bubble> : null}
                </div>

                <div className="relative flex items-center justify-center max-sm:origin-center max-sm:scale-[0.62]">
                  {after(scene, "write") ? (
                    <motion.div
                      initial={{ y: -30, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      className="relative"
                    >
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={`${scene === "templates" ? "cycle" : templateId}-${cvLanguage}`}
                          initial={{ rotateY: 90, opacity: 0 }}
                          animate={{ rotateY: 0, opacity: 1 }}
                          exit={{ rotateY: -90, opacity: 0 }}
                          transition={{ duration: 0.35 }}
                        >
                          {scene === "templates" ? (
                            <TemplateCycle language={cvLanguage} />
                          ) : (
                            <MiniCv templateId={templateId} language={cvLanguage} scale={0.6} />
                          )}
                        </motion.div>
                      </AnimatePresence>
                      <div className="absolute right-3 top-3">
                        <Avatar />
                      </div>
                      {scene === "write" ? (
                        <motion.div
                          aria-hidden
                          initial={{ scaleY: 1 }}
                          animate={{ scaleY: 0 }}
                          transition={{ duration: 3, ease: "linear" }}
                          className="cv-paper absolute inset-x-[3px] bottom-[3px] top-24 origin-bottom bg-white"
                        />
                      ) : null}
                    </motion.div>
                  ) : (
                    <Mascot size={96} mood="thinking" />
                  )}

                  {scene === "languages" ? (
                    <motion.ul
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="absolute right-0 top-1/2 grid -translate-y-1/2 grid-cols-3 gap-1 border-[3px] border-ink bg-paper p-2 text-xs"
                    >
                      {RESUME_LANGUAGES.map((language) => (
                        <motion.li
                          key={language.code}
                          animate={language.code === "en" ? { scale: [1, 1.15, 1] } : undefined}
                          transition={{ delay: 0.8, duration: 0.5 }}
                          className={cn("px-1.5 py-0.5", language.code === "en" && "bg-primary text-white")}
                        >
                          {language.name}
                        </motion.li>
                      ))}
                    </motion.ul>
                  ) : null}
                </div>
              </motion.div>
            ) : scene === "stream" ? (
              <TemplateStream key="stream" language="en" />
            ) : scene === "apply" ? (
              <ApplyFlow key="apply" />
            ) : (
              <motion.div
                key="logo"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 20 }}
                className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center"
              >
                <Image src="/brand/logo.png" alt="" width={120} height={120} className="[image-rendering:pixelated]" />
                <p className="font-pixel text-5xl">
                  CV.<span className="text-primary">AI</span>
                </p>
                <p className="max-w-md">{t("film.tagline")}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      {reduced ? null : (
        <button
          type="button"
          onClick={() => {
            setIndex(0);
            setRun((n) => n + 1);
          }}
          className="mt-3 text-sm underline underline-offset-4"
        >
          {t("film.replay")}
        </button>
      )}
    </div>
  );
}

function TemplateCycle({ language }: { language: string }) {
  const ids = ["klasik", "modern", "mor"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setI((n) => Math.min(n + 1, ids.length - 1)), 900);
    return () => clearInterval(timer);
  }, [ids.length]);
  return (
    <AnimatePresence mode="wait">
      <motion.div key={ids[i]} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
        <MiniCv templateId={ids[i]} language={language} scale={0.6} />
      </motion.div>
    </AnimatePresence>
  );
}

/** Every template streams right to left: slow at first, then faster. */
function TemplateStream({ language }: { language: string }) {
  const width = TEMPLATES.length * 264;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center overflow-hidden">
      <motion.div
        className="flex gap-6 pl-[60%]"
        initial={{ x: 0 }}
        animate={{ x: -width }}
        transition={{ duration: 5, ease: [0.6, 0, 0.9, 0.6] }}
      >
        {TEMPLATES.map((template) => (
          <div key={template.id} className="shrink-0 text-center">
            <MiniCv templateId={template.id} language={language} scale={0.4} />
            <p className="mt-2 font-pixel text-sm">{template.name}</p>
          </div>
        ))}
      </motion.div>
    </motion.div>
  );
}

function ApplyFlow() {
  const t = useT();
  const stages: { key: string; label: string; at: number }[] = [
    { key: "apply", label: t("film.apply"), at: 0.6 },
    { key: "ats", label: t("film.ats"), at: 1.5 },
    { key: "interview", label: t("film.interview"), at: 2.6 },
  ];
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="scene-dark absolute inset-0 flex flex-col items-center justify-center gap-6 p-6"
    >
      <motion.div initial={{ y: -80, rotate: -8, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 16 }}>
        <PixelIcon name="cv" size={64} className="text-paper" />
      </motion.div>
      <ol className="flex flex-wrap items-center justify-center gap-3">
        {stages.map((stage) => (
          <motion.li
            key={stage.key}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: stage.at }}
            className="flex items-center gap-2 border-[3px] border-primary-glow px-3 py-2 font-pixel"
          >
            {stage.key === "ats" ? <AtsRing score={87} size={40} stroke={5} delay={stage.at} label={stage.label} /> : null}
            {stage.label}
            <PixelIcon name="check" size={18} className="text-score-high" />
          </motion.li>
        ))}
      </ol>
      <motion.p
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 3.6, type: "spring", stiffness: 300, damping: 14 }}
        className="font-pixel text-4xl text-score-high sm:text-5xl"
      >
        {t("film.offer")}
      </motion.p>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.8 }}>
        <Mascot size={64} mood="happy" sparks />
      </motion.div>
    </motion.div>
  );
}
