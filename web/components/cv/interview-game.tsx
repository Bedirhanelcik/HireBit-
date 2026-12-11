"use client";

/**
 * "İlk CV'm" (plan 2.2-A): short questions, then scenario scenes with
 * choices. The Interview agent turns the answers into competencies; every
 * competency is shown for the user to accept or refuse, and only accepted
 * ones reach the resume. Not a psychological test, and it says so.
 */

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ContactFields } from "@/components/cv/contact-fields";
import { CvDesigner, useCvLook } from "@/components/cv/cv-designer";
import { PixelScene } from "@/components/cv/pixel-scene";
import { SaveBar } from "@/components/cv/save-bar";
import { WrittenReport } from "@/components/cv/written-report";
import { Mascot } from "@/components/pixel/mascot";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { SceneHeader } from "@/components/scene/scene-header";
import { COMPETENCY_LABELS } from "@/lib/cv/draft";
import { FACT_QUESTIONS, SCENARIOS } from "@/lib/cv/interview-script";
import { runCv } from "@/lib/cv/run";
import type { CompetencyKey, Contact, InterviewAnswer, InterviewQuestion, WrittenResume } from "@/lib/cv/types";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

const NOTICE = "Bu psikolojik bir test değildir.";
const MAX_FOLLOW_UPS = 3;

type Step =
  | { kind: "intro" }
  | { kind: "question"; index: number }
  | { kind: "thinking" }
  | { kind: "confirm" }
  | { kind: "contact" }
  | { kind: "writing" }
  | { kind: "done" };

type Proposal = { competency: CompetencyKey; evidence: string; decision: "yes" | "no" | null };

export function InterviewGame({ consented }: { consented: boolean }) {
  const reduced = useReducedMotion();
  const [queue, setQueue] = useState<(InterviewQuestion & { placeholder?: string; optional?: boolean; scene?: string })[]>([
    ...FACT_QUESTIONS,
    ...SCENARIOS,
  ]);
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

  const total = queue.length;
  const current = step.kind === "question" ? queue[step.index] : null;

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
    const result = await runCv({ mode: "interview", question: "Cevaplarımdan yetkinliklerimi çıkar.", threadId, answers: JSON.stringify(all) });
    if (!result.ok || !result.interview) {
      setError(result.ok ? "Cevaplar okunamadı." : result.message);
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
      question: "İlk CV'mi oluştur.",
      threadId,
      answers: JSON.stringify(answers),
      competencies: JSON.stringify(confirmed),
      contact: JSON.stringify(contact),
    });
    if (!result.ok || !result.written) {
      playSound("bonk");
      setError(result.ok ? "CV yazılamadı." : result.message);
      setStep({ kind: "contact" });
      return;
    }
    playSound("ding");
    setWritten({ ...result.written, contact: { ...result.written.contact, ...Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) } });
    setStep({ kind: "done" });
  }

  const enter = reduced ? { opacity: 0 } : { opacity: 0, x: 40 };
  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <div className="mx-auto max-w-3xl px-4 pb-32 sm:px-6">
        <p className="font-pixel text-sm text-primary">{NOTICE}</p>
        {step.kind === "question" ? (
          <div aria-hidden className="mt-3 h-3 border-2 border-ink bg-paper">
            <div className="h-full origin-left bg-primary transition-transform duration-300" style={{ transform: `scaleX(${(step.index + 1) / total})` }} />
          </div>
        ) : null}

        <AnimatePresence mode="wait">
          <motion.div key={step.kind === "question" ? `q${step.index}` : step.kind} initial={enter} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="mt-6">
            {step.kind === "intro" ? (
              <PixelCard innerClassName="flex flex-col items-center gap-5 bg-paper p-8 text-center">
                <Mascot mood="happy" size={112} sparks />
                <h1 className="text-4xl font-bold">İlk CV&apos;n</h1>
                <p>
                  Sana birkaç kısa soru soracağım, sonra üç küçük durum oynayacağız. Cevaplarından yetkinliklerini çıkaracağım; her birini sen onaylamadan CV&apos;ne girmeyecek.
                </p>
                <p className="text-sm text-muted">{NOTICE} Doğru ya da yanlış cevap yok.</p>
                <PixelButton size="lg" icon="play" onClick={() => setStep({ kind: "question", index: 0 })}>
                  BAŞLA
                </PixelButton>
              </PixelCard>
            ) : null}

            {current ? (
              <PixelCard innerClassName="space-y-5 bg-paper p-6">
                {current.kind === "scenario" ? <PixelScene scene={(current as { scene?: string }).scene ?? "team"} /> : null}
                <div className="flex items-start gap-3">
                  <Mascot size={48} idle={false} label="" mood={current.kind === "scenario" ? "thinking" : "normal"} />
                  <h1 className="text-2xl font-bold">{current.text}</h1>
                </div>
                {current.options.length ? (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {current.options.map((option) => (
                      <li key={option}>
                        <button
                          type="button"
                          onClick={() => next(option)}
                          onPointerEnter={() => playSound("hover")}
                          className="h-full w-full border-[3px] border-ink bg-paper p-4 text-left transition-transform hover:-translate-y-1 hover:bg-primary-soft focus-visible:-translate-y-1"
                        >
                          {option}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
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
                    aria-label={current.options.length ? "Kendi cevabın" : "Cevabın"}
                    placeholder={current.options.length ? "ya da kendi cevabını yaz…" : ((current as { placeholder?: string }).placeholder ?? "Cevabın…")}
                    rows={3}
                    className="w-full border-[3px] border-ink bg-field p-3"
                  />
                  <div className="flex flex-wrap gap-3">
                    <PixelButton type="submit" disabled={!draft.trim()} icon="arrowRight">
                      Devam
                    </PixelButton>
                    {current.kind === "fact" ? (
                      <PixelButton variant="secondary" onClick={() => next(null)}>
                        Geç
                      </PixelButton>
                    ) : null}
                  </div>
                </form>
              </PixelCard>
            ) : null}

            {step.kind === "thinking" || step.kind === "writing" ? (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <Mascot mood="thinking" size={112} />
                <p className="font-pixel text-2xl" aria-live="polite">
                  {step.kind === "thinking" ? "Interview Agent cevaplarını okuyor…" : "Writer CV'ni yazıyor, Critic her cümleyi kontrol ediyor…"}
                </p>
              </div>
            ) : null}

            {step.kind === "confirm" ? (
              <div className="space-y-5">
                <h1 className="text-3xl font-bold">Bunlar sende var mı?</h1>
                <p className="text-muted">
                  Cevaplarından bu yetkinlikleri çıkardım. Yalnızca onayladıkların CV&apos;ne girer. {NOTICE}
                </p>
                {error ? <p role="alert" className="text-danger">{error}</p> : null}
                <ul className="space-y-3">
                  {proposals.map((proposal, i) => (
                    <li key={proposal.competency}>
                      <PixelCard frame={proposal.decision === "yes" ? "primary" : "ink"} innerClassName={cn("flex flex-col gap-3 p-4 sm:flex-row sm:items-center", proposal.decision === "yes" ? "bg-primary-soft" : "bg-paper", proposal.decision === "no" && "opacity-50")}>
                        <div className="flex-1">
                          <p className="font-pixel text-xl">{COMPETENCY_LABELS[proposal.competency] ?? proposal.competency}</p>
                          <p className="text-sm text-muted">Dayanak: “{proposal.evidence}”</p>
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
                              {decision === "yes" ? "Evet, bende var" : "Hayır"}
                            </button>
                          ))}
                        </div>
                      </PixelCard>
                    </li>
                  ))}
                </ul>
                {!proposals.length ? <p className="text-muted">Bu sefer bir yetkinlik çıkaramadım; CV yine cevaplarından yazılacak.</p> : null}
                <PixelButton icon="arrowRight" disabled={proposals.some((p) => p.decision === null)} onClick={() => setStep({ kind: "contact" })}>
                  Devam
                </PixelButton>
              </div>
            ) : null}

            {step.kind === "contact" ? (
              <PixelCard innerClassName="space-y-5 bg-paper p-6">
                <h1 className="text-3xl font-bold">Son adım: iletişim</h1>
                <p className="text-muted">Bu bilgiler CV&apos;nin başına eklenir; yazan ajana gönderilmez.</p>
                {error ? <p role="alert" className="text-danger">{error}</p> : null}
                <ContactFields value={contact} onChange={setContact} />
                <PixelButton icon="sparkle" onClick={() => void create()}>
                  CV&apos;mi oluştur
                </PixelButton>
              </PixelCard>
            ) : null}

            {step.kind === "done" && written ? (
              <div className="space-y-8">
                <h1 className="text-4xl font-bold">İlk CV&apos;n hazır!</h1>
                <CvDesigner draft={written.resume} contact={written.contact} highlight look={look} onLook={setLook} />
                <WrittenReport written={written} />
                <SaveBar draft={written.resume} contact={written.contact} source="created" askConsent={!consented} />
                <PixelButton variant="secondary" href="/ats-simulasyonu">
                  Bu CV ile ilanlara bak
                </PixelButton>
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </main>
  );
}
