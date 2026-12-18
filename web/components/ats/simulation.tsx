"use client";

/** The ATS simulation, screen by screen (plan 2.3), driven by `lib/ats/machine`. */

import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { ApplyConfirm } from "@/components/ats/apply-confirm";
import { AtsIntro, IntroChoice } from "@/components/ats/ats-intro";
import { Chatbot, type ChatLine } from "@/components/ats/chatbot";
import { DropZone } from "@/components/ats/drop-zone";
import { JobCard } from "@/components/ats/job-card";
import { JobDetail } from "@/components/ats/job-detail";
import { ResultScreen, type ResultView } from "@/components/ats/result-screen";
import { useScene } from "@/components/motion/scene-transition";
import { SceneEnter } from "@/components/motion/scene-enter";
import { PixelButton } from "@/components/pixel/pixel-button";
import { SceneHeader } from "@/components/scene/scene-header";
import { factsFrom, reviewMessages, say } from "@/lib/ats/chatbot-rules";
import { initialState, needsConfirm, reduce } from "@/lib/ats/machine";
import type { AnalyzedResume, ApplicationSummary, RankedJob, SavedResume } from "@/lib/ats/types";
import { putHandoff } from "@/lib/cv/handoff";
import { contactFromResume } from "@/lib/identity/profile-shared";
import { useReducedMotion } from "@/lib/motion";
import { useLocale, useT } from "@/lib/i18n/client";
import { errorText } from "@/lib/i18n/errors";
import { playSound } from "@/lib/sound/sound-manager";

type Chat = { key: string; lines: ChatLine[]; waiting: boolean; actions: "list" | "close" | "retry" | null } | null;

async function postJson<T>(url: string, body: unknown, offline: string): Promise<{ ok: true } & T | { ok: false; message: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    return result.ok ? result : { ...result, message: errorText(result, offline) };
  } catch {
    return { ok: false, message: offline };
  }
}

function viewOfJob(job: RankedJob): ResultView {
  return {
    title: job.structured.title,
    company: job.company.name,
    score: job.match.score,
    matched: job.match.skills.filter((s) => s.status === "matched").map((s) => s.skill),
    missing: job.match.skills.filter((s) => s.status !== "matched").map((s) => s.skill),
    factors: job.match.factors,
  };
}

function viewOfApplication(application: ApplicationSummary): ResultView {
  return {
    title: application.title,
    company: application.company,
    score: application.score ?? 0,
    matched: application.breakdown.matched ?? [],
    missing: application.breakdown.missing ?? [],
    factors: (application.breakdown.factors ?? []).map((f) => ({
      key: f.key,
      label: f.key,
      weighted_points: f.points,
      weight: f.weight,
    })),
  };
}

export function Simulation({
  savedResumes,
  applications,
  consented,
  presetResumeId = null,
}: {
  savedResumes: SavedResume[];
  applications: ApplicationSummary[];
  consented: boolean;
  presetResumeId?: string | null;
}) {
  const [state, send] = useReducer(
    reduce,
    { savedResumes, applications, consented, threadId: "", presetResumeId },
    initialState,
  );
  const [chat, setChat] = useState<Chat>(null);
  const [vanishing, setVanishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { go } = useScene();
  const t = useT();
  const locale = useLocale();
  const reduced = useReducedMotion();
  const listTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const returning = savedResumes.length > 0 || applications.length > 0;

  useEffect(() => () => clearTimeout(listTimer.current), []);

  const match = useCallback(async () => {
    send({ type: "MATCH" });
    const key = crypto.randomUUID();
    setChat({ key, lines: [{ text: say("start", Math.random, "", locale), mood: "thinking" }], waiting: true, actions: null });
    // Rule-based progress while the agents work, so the wait is never one frozen line.
    const progress = (["progress1", "progress2", "progress3"] as const).map((line, i) =>
      setTimeout(
        () => setChat((c) => (c && c.key === key && c.waiting ? { ...c, lines: [...c.lines, { text: say(line, Math.random, "", locale), mood: "thinking" }] } : c)),
        3500 + i * 5000,
      ),
    );
    const stopProgress = () => progress.forEach(clearTimeout);

    const form = new FormData();
    if (state.file) form.append("file", state.file);
    if (state.savedPick?.versionId) form.append("versionId", state.savedPick.versionId);
    if (state.threadId) form.append("threadId", state.threadId);
    let body: Record<string, unknown>;
    try {
      body = await (await fetch("/api/ats/match", { method: "POST", body: form })).json();
    } catch {
      body = { ok: false, message: t("common.serverDown") };
    }

    stopProgress();
    if (!body.ok) {
      const message = errorText(body, t("ats.failed"));
      send({ type: "FAILED", message });
      setChat((c) => c && { ...c, waiting: false, actions: "retry", lines: [...c.lines, { text: message, mood: "worried" }] });
      return;
    }
    const analysis = body.analysis as Omit<AnalyzedResume, "fileName" | "resumeId" | "versionId">;
    const resume: AnalyzedResume = {
      ...analysis,
      fileName: (body.fileName as string | null) ?? null,
      resumeId: state.savedPick?.id ?? null,
      versionId: state.savedPick?.versionId ?? null,
    };
    send({ type: "MATCHED", resume, jobs: body.jobs as RankedJob[], threadId: String(body.threadId ?? "") });
    const review = reviewMessages(factsFrom(resume.structured, resume.text, resume.pageCount), Math.random, locale);
    setChat((c) =>
      c && {
        ...c,
        waiting: false,
        actions: "list",
        lines: [...c.lines, ...review, { text: say("done", Math.random, "", locale), mood: "happy" }],
      },
    );
  }, [state.file, state.savedPick, state.threadId, locale, t]);

  const showList = useCallback(() => {
    setChat(null);
    send({ type: "SHOW_LIST" });
    const count = state.jobs.length;
    clearTimeout(listTimer.current);
    listTimer.current = setTimeout(
      () => setChat({ key: crypto.randomUUID(), lines: [{ text: say("listed", Math.random, "", locale), mood: "happy" }], waiting: false, actions: "close" }),
      reduced ? 300 : count * 120 + 1500,
    );
  }, [state.jobs.length, reduced, locale]);

  const loadAdvice = useCallback(
    async (job: RankedJob, applicationId: string | null) => {
      if (!state.resume) return;
      send({ type: "ADVICE_LOADING" });
      const result = await postJson<{ advice: { summary: string; next_steps: string[] } }>("/api/ats/advice", {
        jobId: job.id,
        structured: state.resume.structured,
        text: state.resume.text,
        threadId: state.threadId || null,
        applicationId,
      }, t("common.serverDown"));
      if (result.ok) send({ type: "ADVICE", summary: result.advice.summary, nextSteps: result.advice.next_steps ?? [] });
      else send({ type: "ADVICE_FAILED", message: result.message });
    },
    [state.resume, state.threadId, t],
  );

  const apply = useCallback(
    async (job: RankedJob, consent: boolean) => {
      const view = viewOfJob(job);
      const result = await postJson<{ id: string; applications: ApplicationSummary[] }>("/api/ats/apply", {
        jobId: job.id,
        versionId: state.saved?.versionId ?? null,
        score: job.match.score,
        matched: view.matched,
        missing: view.missing,
        factors: job.match.factors.map((f) => ({ key: f.key, points: f.weighted_points, weight: f.weight })),
        consent,
        contact: consent && state.resume ? contactFromResume(state.resume.structured.contact) : undefined,
      }, t("common.serverDown"));
      playSound("drop");
      send({
        type: "APPLIED",
        job,
        id: result.ok ? result.id : null,
        applications: result.ok ? result.applications : undefined,
      });
      void loadAdvice(job, result.ok ? result.id : null);
    },
    [state.saved, state.resume, loadAdvice, t],
  );

  const requestApply = (job: RankedJob) => {
    if (needsConfirm(state, job)) send({ type: "APPLY", job });
    else void apply(job, false);
  };

  const saveResume = async (): Promise<boolean> => {
    if (state.saved) return true;
    if (!state.resume) return false;
    const form = new FormData();
    if (state.file) form.append("file", state.file);
    form.append("structured", JSON.stringify(state.resume.structured));
    form.append("text", state.resume.text ?? "");
    form.append("pageCount", String(state.resume.pageCount ?? ""));
    form.append("title", state.resume.structured.contact?.full_name ? `${state.resume.structured.contact.full_name} CV` : t("ats.myCv"));
    try {
      const body = await (await fetch("/api/ats/resumes", { method: "POST", body: form })).json();
      if (body.ok) send({ type: "SAVED", resumeId: body.resumeId, versionId: body.versionId });
      return Boolean(body.ok);
    } catch {
      return false;
    }
  };

  const deleteResume = async () => {
    setVanishing(true);
    playSound("puf");
    if (state.saved) await fetch(`/api/ats/resumes/${state.saved.resumeId}`, { method: "DELETE" }).catch(() => null);
    setTimeout(() => void go("/"), reduced ? 100 : 550);
  };

  const chatActions = useMemo(() => {
    if (!chat?.actions) return null;
    if (chat.actions === "list")
      return (
        <PixelButton variant="darkPrimary" icon="arrowRight" onClick={showList} autoFocus>
          {t("ats.chat.showList")}
        </PixelButton>
      );
    if (chat.actions === "retry")
      return (
        <PixelButton variant="darkPrimary" onClick={() => setChat(null)} autoFocus>
          {t("ats.chat.ok")}
        </PixelButton>
      );
    return (
      <PixelButton variant="darkPrimary" onClick={() => setChat(null)} autoFocus>
        {t("ats.chat.letsSee")}
      </PixelButton>
    );
  }, [chat?.actions, showList, t]);

  const resultView = state.viewing ? viewOfApplication(state.viewing) : state.current ? viewOfJob(state.current.job) : null;
  const resultAdvice = state.viewing
    ? ({ state: "stored", summary: state.viewing.advisorComment } as const)
    : (state.current?.advice ?? { state: "idle" as const });

  return (
    <main id="main" className="scene-dark scene-ats scanlines min-h-dvh">
      <SceneHeader tone="dark" />

      {state.phase === "welcome" ? (
        <AtsIntro question={returning ? t("ats.welcomeBack") : t("ats.before")}>
          {returning ? (
            <>
              {savedResumes.length ? (
                <IntroChoice>
                  <PixelButton variant="darkPrimary" onClick={() => send({ type: "CHOOSE_UPLOAD" })}>
                    {t("ats.reuse")}
                  </PixelButton>
                </IntroChoice>
              ) : null}
              {applications.length ? (
                <IntroChoice>
                  <PixelButton variant="dark" onClick={() => send({ type: "SHOW_HISTORY" })}>
                    {t("ats.myApplications")}
                  </PixelButton>
                </IntroChoice>
              ) : null}
              <IntroChoice>
                <PixelButton variant="dark" iconLeft="upload" onClick={() => send({ type: "CHOOSE_UPLOAD" })}>
                  {t("ats.uploadNew")}
                </PixelButton>
              </IntroChoice>
            </>
          ) : (
            <>
              <IntroChoice>
                <PixelButton variant="darkPrimary" size="lg" iconLeft="upload" onClick={() => send({ type: "CHOOSE_UPLOAD" })}>
                  {t("ats.haveCv")}
                </PixelButton>
              </IntroChoice>
              <IntroChoice>
                <PixelButton variant="dark" size="lg" href="/cv-olustur">
                  {t("ats.noCv")}
                </PixelButton>
              </IntroChoice>
            </>
          )}
        </AtsIntro>
      ) : null}

      {state.phase === "upload" || state.phase === "matching" ? (
        <SceneEnter className="mx-auto max-w-3xl px-4 pb-24 pt-6">
          <h1 className="text-4xl font-bold sm:text-5xl">{t("ats.upload.title")}</h1>
          <p className="mt-3 text-muted-dark">{t("ats.upload.text")}</p>
          <div className="mt-8">
            <DropZone
              file={state.file}
              disabled={state.phase === "matching"}
              onFile={(file) => send({ type: "FILE", file })}
            />
          </div>
          {state.savedResumes.length ? (
            <div className="mt-2">
              <h2 className="font-pixel text-xl">{t("ats.useSaved")}</h2>
              <ul className="mt-3 flex flex-wrap gap-3">
                {state.savedResumes.map((resume) => (
                  <li key={resume.id}>
                    <button
                      type="button"
                      aria-pressed={state.savedPick?.id === resume.id}
                      onClick={() => {
                        playSound("click");
                        send({ type: "PICK_SAVED", resume });
                      }}
                      className="border-[3px] border-night-line px-4 py-2 text-left hover:border-primary-glow aria-pressed:border-score-high aria-pressed:bg-score-high/10"
                    >
                      <span className="block font-bold">{resume.title}</span>
                      <span className="text-sm text-muted-dark">
                        {new Date(resume.createdAt).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {state.error ? (
            <p role="alert" className="mt-6 border-[3px] border-score-low p-4 text-score-low">
              {state.error}
            </p>
          ) : null}
          <div className="mt-8 flex flex-col gap-4 sm:flex-row">
            <PixelButton
              variant="darkPrimary"
              icon="arrowRight"
              disabled={!(state.file || state.savedPick) || state.phase === "matching"}
              onClick={() => void match()}
            >
              {t("ats.match")}
            </PixelButton>
            <PixelButton
              variant="dark"
              disabled={state.phase === "matching"}
              onClick={() => send({ type: "CLEAR_RESUME" })}
            >
              {t("ats.uploadNew")}
            </PixelButton>
          </div>
        </SceneEnter>
      ) : null}

      {state.phase === "list" ? (
        <section aria-labelledby="list-title" className="mx-auto max-w-4xl px-4 pb-24 pt-6">
          <h1 id="list-title" className="text-4xl font-bold sm:text-5xl">
            {t("ats.list.title")}
          </h1>
          <p className="mt-2 text-muted-dark">{t("ats.list.text", { n: state.jobs.length })}</p>
          <ol className="mt-8 space-y-4">
            {state.jobs.map((job, index) => (
              <JobCard
                key={job.id}
                job={job}
                index={index}
                onApply={() => requestApply(job)}
                onDetail={() => send({ type: "OPEN_DETAIL", job })}
              />
            ))}
          </ol>
        </section>
      ) : null}

      {(state.phase === "result" || state.phase === "history") && resultView ? (
        <motion.div
          animate={vanishing && !reduced ? { scale: 0.2, rotate: -8, opacity: 0 } : { scale: 1, rotate: 0, opacity: 1 }}
          transition={{ duration: 0.5, ease: [0.32, 0, 0.67, 0] }}
        >
          <ResultScreen
            key={state.viewing?.id ?? state.current?.id ?? "current"}
            view={resultView}
            advice={resultAdvice}
            applications={state.applications}
            currentId={state.viewing?.id ?? state.current?.id ?? null}
            onOpenApplication={(application) => send({ type: "VIEW_APPLICATION", application })}
            actions={
              <>
                {state.current && !state.viewing ? (
                  <PixelButton
                    variant="darkPrimary"
                    icon="sparkle"
                    href={`/cv-olustur/ilana-gore?ilan=${state.current.job.id}`}
                    onClick={() =>
                      state.resume &&
                      putHandoff({
                        structured: state.resume.structured,
                        text: state.resume.text,
                        label: state.resume.fileName ?? t("ats.handoffLabel"),
                      })
                    }
                  >
                    {t("ats.improve")}
                  </PixelButton>
                ) : null}
                {state.resume ? (
                  <PixelButton variant="dark" onClick={() => send({ type: "SHOW_LIST" })}>
                    {t("ats.otherPosts")}
                  </PixelButton>
                ) : null}
                <PixelButton variant="dark" onClick={() => send({ type: "RESTART" })}>
                  {t("ats.restart")}
                </PixelButton>
                <PixelButton variant="dark" href="/cvlerim">
                  {t("ats.seeCvs")}
                </PixelButton>
                <PixelButton variant="dark" iconLeft="home" href="/">
                  {t("nav.back")}
                </PixelButton>
                {state.resume ? (
                  <>
                    <PixelButton
                      variant="darkPrimary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await saveResume();
                        setBusy(false);
                        void go("/");
                      }}
                    >
                      {t("ats.saveHome")}
                    </PixelButton>
                    <PixelButton variant="danger" iconLeft="trash" disabled={busy} onClick={() => void deleteResume()}>
                      {t("ats.deleteHome")}
                    </PixelButton>
                  </>
                ) : null}
              </>
            }
          />
        </motion.div>
      ) : null}

      {state.phase === "history" && !state.viewing ? (
        <SceneEnter className="mx-auto max-w-3xl px-4 pb-24 pt-6">
          <h1 className="text-4xl font-bold">{t("ats.myApplications")}</h1>
          <ul className="mt-6 space-y-3">
            {state.applications.map((application) => (
              <li key={application.id}>
                <button
                  type="button"
                  onClick={() => send({ type: "VIEW_APPLICATION", application })}
                  className="flex w-full items-center justify-between border-[3px] border-night-line p-4 text-left hover:border-primary-glow"
                >
                  <span>
                    <span className="block font-pixel text-xl">{application.title}</span>
                    <span className="text-sm text-muted-dark">
                      {application.company} · {new Date(application.createdAt).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB")}
                    </span>
                  </span>
                  <span className="font-pixel text-2xl">{application.score ?? "–"}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <PixelButton variant="darkPrimary" iconLeft="upload" onClick={() => send({ type: "RESTART" })}>
              {t("ats.uploadNew")}
            </PixelButton>
          </div>
        </SceneEnter>
      ) : null}

      {chat ? (
        <Chatbot
          key={chat.key}
          open
          lines={chat.lines}
          waiting={chat.waiting}
          onClose={() => (chat.actions === "list" ? showList() : chat.waiting ? undefined : setChat(null))}
          actions={chatActions}
          label={t("bot.title")}
        />
      ) : null}

      <JobDetail job={state.detail} onClose={() => send({ type: "CLOSE_DETAIL" })} onApply={requestApply} />
      <ApplyConfirm
        key={state.confirm?.id ?? "none"}
        job={state.confirm}
        askConsent={!state.consentAsked}
        onCancel={() => send({ type: "CANCEL_APPLY" })}
        onConfirm={(consent) => state.confirm && void apply(state.confirm, consent)}
      />
    </main>
  );
}
