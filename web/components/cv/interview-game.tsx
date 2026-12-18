"use client";

/**
 * "İlk CV'm" (plan 2.2-A): short questions, then scenario scenes with
 * choices. The Interview agent turns the answers into competencies; every
 * competency is shown for the user to accept or refuse, and only accepted
 * ones reach the resume. Not a psychological test, and it says so.
 *
 * Each question is a centred "level card": a counter, the pixel scene for
 * scenarios, the question with the mascot, and the choices as keyed cards
 * (keys 1-4 pick them too).
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { ContactFields } from "@/components/cv/contact-fields";
import { CvDesigner, useCvLook } from "@/components/cv/cv-designer";
import { PixelScene } from "@/components/cv/pixel-scene";
import { SaveBar } from "@/components/cv/save-bar";
import { WrittenReport } from "@/components/cv/written-report";
import { Mascot } from "@/components/pixel/mascot";
import { WorkingLine } from "@/components/pixel/working-line";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { SceneHeader } from "@/components/scene/scene-header";
import { interviewScript } from "@/lib/cv/interview-script";
import { withoutPhoto } from "@/lib/cv/photo";
import { runCv } from "@/lib/cv/run";
import { translateResume } from "@/lib/cv/translate";
import type { CompetencyKey, Contact, InterviewAnswer, InterviewQuestion, WrittenResume } from "@/lib/cv/types";
import { useLocale, useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

const MAX_FOLLOW_UPS = 3;
const KEYS = ["1", "2", "3", "4"];

type Step =
  | { kind: "intro" }
  | { kind: "question"; index: number }
  | { kind: "thinking" }
  | { kind: "confirm" }
  | { kind: "contact" }
  | { kind: "writing" }
  | { kind: "done" };

type Proposal = { competency: CompetencyKey; evidence: string; decision: "yes" | "no" | null };
type Question = InterviewQuestion & { placeholder?: string; optional?: boolean; scene?: string };

export function InterviewGame({ consented }: { consented: boolean }) {
  const t = useT();
  const locale = useLocale();
  const reduced = useReducedMotion();
  const script = interviewScript(locale);
  const [queue, setQueue] = useState<Question[]>([...script.facts, ...script.scenarios]);
  const [step, setStep] = useState<Step>({ kind: "intro" });
  const [answers, setAnswers] = useState<InterviewAnswer[]>([]);
  const [draft, setDraft] = useState("");
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [followUps, setFollowUps] = useState(0);
  const [contact, setContact] = useState<Contact>({ full_name: null, email: null, phone: null, location: null });
  const [written, setWritten] = useState<WrittenResume | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [look, setLook] = useCvLook();

  // The scripted questions are the same in every language and in the same
  // order, so they are read from the current language on every render: a
  // language switch mid-game changes the question on screen. Follow-ups come
  // from the Interview agent, already in the language of the run.
  const base: Question[] = [...script.facts, ...script.scenarios];
  const total = queue.length;
  const current = step.kind === "question" ? ((step.index < base.length ? base[step.index] : queue[step.index]) as Question) : null;
  const scenarioCount = queue.filter((q) => q.kind === "scenario").length;
  const scenarioNumber = current?.kind === "scenario" ? queue.slice(0, step.kind === "question" ? step.index + 1 : 0).filter((q) => q.kind === "scenario").length : 0;
  const competency = (key: string) => (["communication", "teamwork", "problem_solving", "leadership", "adaptability"].includes(key) ? t(`comp.${key}` as MessageKey) : key);

  function next(answer: string | null) {
    if (step.kind !== "question" || !current) return;
    playSound("click");
    const updated = answer ? [...answers, { question: current.text, answer, kind: current.kind }] : answers;
    setAnswers(updated);
    setDraft("");
    if (step.index + 1 < queue.length) setStep({ kind: "question", index: step.index + 1 });
    else void review(updated);
  }

  async function review(all: InterviewAnswer[]) {
    setError(null);
    setStep({ kind: "thinking" });
    const result = await runCv({ mode: "interview", question: t("iv.agentQuestion"), threadId, answers: JSON.stringify(all) });
    if (!result.ok || !result.interview) {
      setError(result.ok ? t("iv.readFailed") : result.message);
      setStep({ kind: "confirm" });
      return;
    }
    setThreadId(result.threadId);
    const known = new Set(proposals.map((p) => p.competency));
    setProposals((list) => [
      ...list,
      ...result.interview!.proposed_competencies.filter((p) => !known.has(p.competency)).map((p) => ({ ...p, decision: null })),
    ]);
    const extra = result.interview.next_questions.slice(0, MAX_FOLLOW_UPS - followUps);
    if (!result.interview.complete && extra.length) {
      setFollowUps((n) => n + extra.length);
      setQueue((q) => [...q, ...extra]);
      setStep({ kind: "question", index: queue.length });
    } else setStep({ kind: "confirm" });
    playSound("ding");
  }

  async function create() {
    setError(null);
    setStep({ kind: "writing" });
    const confirmed = proposals.filter((p) => p.decision === "yes").map(({ competency, evidence }) => ({ competency, evidence }));
    const result = await runCv({
      mode: "create",
      question: t("iv.agentCreate"),
      threadId,
      answers: JSON.stringify(answers),
      competencies: JSON.stringify(confirmed),
      contact: JSON.stringify(withoutPhoto(contact)),
    });
    if (!result.ok || !result.written) {
      playSound("bonk");
      setError(result.ok ? t("iv.writeFailed") : result.message);
      setStep({ kind: "contact" });
      return;
    }
    playSound("ding");
    setWritten({ ...result.written, contact: { ...result.written.contact, ...Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) } });
    setStep({ kind: "done" });
  }

  // Keys 1-4 pick a choice, unless the visitor is typing.
  useEffect(() => {
    if (!current?.options.length) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
      const index = KEYS.indexOf(event.key);
      if (index >= 0 && current.options[index]) next(current.options[index]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const enter = reduced ? { opacity: 0 } : { opacity: 0, x: 48, scale: 0.98 };
  const centred = step.kind !== "done";
  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <div
        className={cn(
          "mx-auto px-4 pb-24 sm:px-6",
          step.kind === "done" ? "max-w-5xl" : "flex min-h-[calc(100dvh-6.5rem)] max-w-4xl flex-col",
          centred && "justify-center",
        )}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={step.kind === "question" ? `q${step.index}` : step.kind}
            initial={enter}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -48 }}
            transition={{ duration: 0.28, ease: [0.33, 1, 0.68, 1] }}
            className="py-6"
          >
            {step.kind === "intro" ? (
              <PixelCard innerClassName="flex flex-col items-center gap-6 bg-paper px-8 py-12 text-center">
                <Mascot mood="happy" size={120} sparks />
                <h1 className="text-5xl font-bold">{t("iv.title")}</h1>
                <p className="max-w-xl text-lg">{t("iv.intro")}</p>
                <p className="text-sm text-muted">
                  {t("iv.notice")} {t("iv.noWrong")}
                </p>
                <PixelButton size="lg" icon="play" onClick={() => setStep({ kind: "question", index: 0 })}>
                  {t("iv.start")}
                </PixelButton>
              </PixelCard>
            ) : null}

            {current && step.kind === "question" ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="border-[3px] border-ink bg-primary px-3 py-1 font-pixel text-sm text-snow">
                    {current.kind === "scenario"
                      ? t("iv.scenario", { n: scenarioNumber, total: scenarioCount })
                      : t("iv.question", { n: step.index + 1, total })}
                  </span>
                  <span className="font-pixel text-xs text-muted">{t("iv.notice")}</span>
                </div>
                <div aria-hidden className="flex gap-1">
                  {queue.map((_, i) => (
                    <span key={i} className={cn("h-2 flex-1 border-2 border-ink", i < step.index ? "bg-primary" : i === step.index ? "bg-primary-glow" : "bg-paper")} />
                  ))}
                </div>

                <PixelCard innerClassName="overflow-hidden bg-paper">
                  {current.kind === "scenario" ? (
                    <div
                      className="cv-paper border-b-[3px] border-ink"
                      style={{
                        // Hard stops that continue the scene's wall, skirting line and floor to the card edges.
                        background:
                          "linear-gradient(to bottom, var(--color-scene-wall) 0 80.5%, var(--color-ink) 80.5% 83.4%, var(--color-scene-floor) 83.4% 88.9%, var(--color-primary-soft) 88.9% 91.7%, var(--color-scene-floor) 91.7%)",
                      }}
                    >
                      <PixelScene scene={current.scene ?? "team"} className="mx-auto max-w-[min(100%,calc(36dvh*64/36))]" />
                    </div>
                  ) : null}
                  <div className="space-y-5 p-5 sm:p-7">
                    <div className="flex items-start gap-4">
                      <Mascot size={56} idle={false} label="" mood={current.kind === "scenario" ? "thinking" : "normal"} className="shrink-0" />
                      {/* A speech bubble in the readable face: long questions in the pixel font were hard to read. */}
                      <div className="relative min-w-0 flex-1 border-[3px] border-ink bg-primary-soft px-4 py-3 shadow-[3px_3px_0_0_var(--color-ink)]">
                        <span aria-hidden className="absolute -left-[11px] top-4 size-0 border-y-[8px] border-r-[10px] border-y-transparent border-r-ink" />
                        <h1 className="font-mono text-lg font-bold leading-relaxed tracking-normal text-ink sm:text-xl">{current.text}</h1>
                      </div>
                    </div>

                    {current.options.length ? (
                      <ul className="grid gap-3 sm:grid-cols-2">
                        {current.options.map((option, i) => (
                          <motion.li
                            key={option}
                            initial={reduced ? false : { opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.12 + i * 0.06 }}
                          >
                            <button
                              type="button"
                              onClick={() => next(option)}
                              onPointerEnter={() => playSound("hover")}
                              className="group flex h-full w-full items-start gap-3 border-[3px] border-ink bg-paper p-4 text-left shadow-[4px_4px_0_0_var(--color-ink)] transition-[transform,box-shadow,background-color] duration-150 hover:-translate-y-1 hover:bg-primary-soft hover:shadow-[4px_8px_0_0_var(--color-ink)] focus-visible:-translate-y-1 active:translate-y-0.5 active:shadow-[2px_2px_0_0_var(--color-ink)]"
                            >
                              <span className="grid size-8 shrink-0 place-items-center border-[3px] border-ink bg-primary font-pixel text-snow group-hover:bg-primary-deep">
                                {KEYS[i]}
                              </span>
                              <span>{option}</span>
                            </button>
                          </motion.li>
                        ))}
                      </ul>
                    ) : null}
                    {current.options.length ? <p className="text-xs text-muted">{t("iv.keys")}</p> : null}

                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (draft.trim()) next(draft.trim());
                      }}
                    >
                      <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        aria-label={current.options.length ? t("iv.own") : t("iv.answer")}
                        placeholder={current.options.length ? t("iv.ownPlaceholder") : (current.placeholder ?? t("iv.answerPlaceholder"))}
                        rows={current.options.length ? 2 : 3}
                        className="w-full border-[3px] border-ink bg-field p-3"
                      />
                      <div className="flex flex-wrap gap-3">
                        <PixelButton type="submit" disabled={!draft.trim()} icon="arrowRight">
                          {t("common.continue")}
                        </PixelButton>
                        {current.kind === "fact" ? (
                          <PixelButton variant="secondary" onClick={() => next(null)}>
                            {t("common.skip")}
                          </PixelButton>
                        ) : null}
                      </div>
                    </form>
                  </div>
                </PixelCard>
              </div>
            ) : null}

            {step.kind === "thinking" || step.kind === "writing" ? (
              <div className="flex flex-col items-center gap-5 py-16 text-center">
                <Mascot mood="thinking" size={120} />
                <WorkingLine
                  key={step.kind}
                  className="text-lg font-bold"
                  lines={
                    step.kind === "thinking"
                      ? [t("wait.read.1"), t("wait.read.2"), t("wait.read.3"), t("wait.read.4")]
                      : [t("wait.write.1"), t("wait.write.2"), t("wait.write.3"), t("wait.write.4"), t("wait.write.5"), t("wait.write.6")]
                  }
                />
              </div>
            ) : null}

            {step.kind === "confirm" ? (
              <div className="space-y-5">
                <h1 className="text-4xl font-bold">{t("iv.confirm")}</h1>
                <p className="text-muted">
                  {t("iv.confirmText")} {t("iv.notice")}
                </p>
                {error ? <p role="alert" className="text-danger">{error}</p> : null}
                <ul className="space-y-3">
                  {proposals.map((proposal, i) => (
                    <li key={proposal.competency}>
                      <PixelCard frame={proposal.decision === "yes" ? "primary" : "ink"} innerClassName={cn("flex flex-col gap-3 p-4 sm:flex-row sm:items-center", proposal.decision === "yes" ? "bg-primary-soft" : "bg-paper", proposal.decision === "no" && "opacity-50")}>
                        <div className="flex-1">
                          <p className="font-pixel text-xl">{competency(proposal.competency)}</p>
                          <p className="text-sm text-muted">{t("iv.basis", { text: proposal.evidence })}</p>
                        </div>
                        <div className="flex gap-2">
                          {(["yes", "no"] as const).map((decision) => (
                            <button
                              key={decision}
                              type="button"
                              aria-pressed={proposal.decision === decision}
                              onClick={() => {
                                playSound(decision === "yes" ? "drop" : "click");
                                setProposals((list) => list.map((p, j) => (j === i ? { ...p, decision } : p)));
                              }}
                              className="border-[3px] border-ink px-3 py-1 font-pixel aria-pressed:bg-ink aria-pressed:text-paper"
                            >
                              {decision === "yes" ? t("iv.yes") : t("iv.no")}
                            </button>
                          ))}
                        </div>
                      </PixelCard>
                    </li>
                  ))}
                </ul>
                {!proposals.length ? <p className="text-muted">{t("iv.none")}</p> : null}
                <PixelButton icon="arrowRight" disabled={proposals.some((p) => p.decision === null)} onClick={() => setStep({ kind: "contact" })}>
                  {t("common.continue")}
                </PixelButton>
              </div>
            ) : null}

            {step.kind === "contact" ? (
              <PixelCard innerClassName="space-y-5 bg-paper p-6">
                <h1 className="text-3xl font-bold">{t("iv.contactTitle")}</h1>
                <p className="text-muted">{t("iv.contactText")}</p>
                {error ? <p role="alert" className="text-danger">{error}</p> : null}
                <ContactFields value={contact} onChange={setContact} />
                <PixelButton icon="sparkle" onClick={() => void create()}>
                  {t("iv.create")}
                </PixelButton>
              </PixelCard>
            ) : null}

            {step.kind === "done" && written ? (
              <div className="space-y-8">
                <h1 className="text-4xl font-bold">{t("iv.ready")}</h1>
                <CvDesigner
                  draft={written.resume}
                  contact={written.contact}
                  highlight
                  look={look}
                  onLook={setLook}
            onTranslate={async (language) => {
              if (!written) return "";
              const result = await translateResume(written, written.contact, language, threadId);
              if (!result.ok) return result.message;
              setThreadId(result.threadId);
              setWritten(result.written);
              return null;
            }}
                />
                <WrittenReport written={written} />
                <SaveBar draft={written.resume} contact={written.contact} source="created" askConsent={!consented} look={look} />
                <PixelButton variant="secondary" href="/ats-simulasyonu">
                  {t("iv.toPosts")}
                </PixelButton>
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </main>
  );
}
