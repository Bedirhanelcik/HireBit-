"use client";

/**
 * "İlana göre CV" (plan 2.2-C): the posting on the left, the resume on the
 * right; each locks once it is in. Then a prompt opens from below, and the
 * result shows before/after scores, the changes and what the Critic refused.
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { CvDesigner, useCvLook } from "@/components/cv/cv-designer";
import { FilePick, InputSlot, Tabs } from "@/components/cv/input-slot";
import { SaveBar } from "@/components/cv/save-bar";
import { WrittenReport } from "@/components/cv/written-report";
import { Mascot } from "@/components/pixel/mascot";
import { WorkingLine } from "@/components/pixel/working-line";
import { PixelButton } from "@/components/pixel/pixel-button";
import { SceneHeader } from "@/components/scene/scene-header";
import type { SavedResume } from "@/lib/ats/types";
import { takeHandoff, type Handoff } from "@/lib/cv/handoff";
import { runCv, type CvRunResult } from "@/lib/cv/run";
import { translateResume } from "@/lib/cv/translate";
import type { WrittenResume } from "@/lib/cv/types";
import { useLocale, useT } from "@/lib/i18n/client";
import { JOB_ACCEPT_ATTRIBUTE } from "@/lib/resume/upload";
import { playSound } from "@/lib/sound/sound-manager";

type JobTab = "text" | "file" | "image";
type ResumeTab = "saved" | "file" | "text";

export function TailorStudio({
  presetJob,
  savedResumes,
  consented,
}: {
  presetJob: { id: string; title: string; company: string } | null;
  savedResumes: SavedResume[];
  consented: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const SUGGESTION = t("tailor.suggestion");
  const [jobTab, setJobTab] = useState<JobTab>("text");
  const [jobText, setJobText] = useState("");
  const [jobFile, setJobFile] = useState<File | null>(null);
  const [job, setJob] = useState<CvRunResult["job"] | null>(null);
  const [jobId, setJobId] = useState<string | null>(presetJob?.id ?? null);

  const [resumeTab, setResumeTab] = useState<ResumeTab>(savedResumes.length ? "saved" : "file");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [savedPick, setSavedPick] = useState<SavedResume | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [resumeLocked, setResumeLocked] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<"job" | "write" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [written, setWritten] = useState<WrittenResume | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [look, setLook] = useCvLook();

  useEffect(() => {
    const carried = takeHandoff();
    if (carried) {
      // Read once after mount: sessionStorage does not exist on the server.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHandoff(carried);
      setResumeLocked(true);
    }
  }, []);

  const jobLocked = Boolean(job || jobId);

  async function lockJob() {
    setError(null);
    setBusy("job");
    const result = await runCv({
      mode: "job",
      jobText: jobTab === "text" ? jobText : null,
      jobFile: jobTab !== "text" ? jobFile : null,
    });
    setBusy(null);
    if (!result.ok) {
      playSound("bonk");
      setError(result.message);
      return;
    }
    playSound("drop");
    setJob(result.job);
  }

  function lockResume() {
    if (!(savedPick || resumeFile || resumeText.trim().length > 80)) {
      playSound("bonk");
      setError(t("tailor.needCv"));
      return;
    }
    setError(null);
    playSound("drop");
    setResumeLocked(true);
  }

  async function write(question: string) {
    setError(null);
    setBusy("write");
    const result = await runCv({
      mode: "tailor",
      question,
      threadId,
      jobId: job ? null : jobId,
      jobStructured: job ? JSON.stringify(job) : null,
      versionId: handoff ? null : (savedPick?.versionId ?? null),
      resumeStructured: handoff ? JSON.stringify(handoff.structured) : null,
      resumeText: handoff ? (handoff.text ?? "") : resumeTab === "text" ? resumeText : null,
      resumeFile: !handoff && resumeTab === "file" ? resumeFile : null,
    });
    setBusy(null);
    if (!result.ok || !result.written) {
      playSound("bonk");
      setError(result.ok ? t("iv.writeFailed") : result.message);
      return;
    }
    playSound("ding");
    setThreadId(result.threadId);
    setWritten(result.written);
  }

  const resumeLabel = handoff?.label ?? savedPick?.title ?? resumeFile?.name ?? t("tailor.pasted");
  const jobLabel = job ? `${job.title}${job.company ? ` · ${job.company}` : ""}` : presetJob ? `${presetJob.title} · ${presetJob.company}` : t("tailor.job");

  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <div className="mx-auto max-w-7xl px-4 pb-32 sm:px-6">
        <h1 className="text-4xl font-bold sm:text-5xl">{t("tailor.title")}</h1>
        <p className="mt-2 text-muted">{t("tailor.lead")}</p>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <InputSlot
            title={t("tailor.job")}
            locked={jobLocked}
            lockedTitle={jobLabel}
            lockedDetail={
              job ? (
                <p className="text-sm text-muted">{t("tailor.wanted", { list: [...job.required_skills, ...job.preferred_skills].slice(0, 8).join(", ") })}</p>
              ) : (
                <p className="text-sm text-muted">{t("tailor.simulated")}</p>
              )
            }
            onUnlock={() => {
              setJob(null);
              setJobId(null);
              setWritten(null);
            }}
            busy={busy === "job"}
          >
            <Tabs
              label={t("tailor.jobHow")}
              value={jobTab}
              onChange={setJobTab}
              options={[
                { value: "text", label: t("tailor.paste") },
                { value: "image", label: t("tailor.screenshot") },
                { value: "file", label: t("tailor.file") },
              ]}
            />
            {jobTab === "text" ? (
              <textarea
                value={jobText}
                onChange={(e) => setJobText(e.target.value)}
                aria-label={t("tailor.jobText")}
                placeholder={t("tailor.jobPlaceholder")}
                className="min-h-48 flex-1 border-[3px] border-ink bg-field p-3"
              />
            ) : (
              <FilePick
                accept={jobTab === "image" ? "image/png,image/jpeg,image/webp" : JOB_ACCEPT_ATTRIBUTE}
                file={jobFile}
                onFile={setJobFile}
                hint={jobTab === "image" ? t("tailor.imageHint") : t("tailor.docHint")}
              />
            )}
            <PixelButton
              onClick={() => void lockJob()}
              disabled={busy !== null || (jobTab === "text" ? jobText.trim().length < 40 : !jobFile)}
            >
              {busy === "job" ? t("tailor.reading") : t("tailor.addJob")}
            </PixelButton>
          </InputSlot>

          <InputSlot
            title="CV"
            locked={resumeLocked}
            lockedTitle={resumeLabel}
            onUnlock={() => {
              setResumeLocked(false);
              setHandoff(null);
              setWritten(null);
            }}
          >
            <Tabs
              label={t("tailor.cvHow")}
              value={resumeTab}
              onChange={setResumeTab}
              options={[
                ...(savedResumes.length ? [{ value: "saved" as const, label: t("tailor.saved") }] : []),
                { value: "file", label: t("tailor.upload") },
                { value: "text", label: t("tailor.write") },
              ]}
            />
            {resumeTab === "saved" ? (
              <ul className="space-y-2">
                {savedResumes.map((resume) => (
                  <li key={resume.id}>
                    <button
                      type="button"
                      aria-pressed={savedPick?.id === resume.id}
                      onClick={() => setSavedPick(resume)}
                      className="w-full border-[3px] border-ink p-3 text-left aria-pressed:bg-primary-soft"
                    >
                      <span className="font-bold">{resume.title}</span>
                      <span className="ml-2 text-sm text-muted">{new Date(resume.createdAt).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : resumeTab === "file" ? (
              <FilePick accept=".pdf,.docx,image/png,image/jpeg,image/webp" file={resumeFile} onFile={setResumeFile} hint={t("tailor.cvHint")} />
            ) : (
              <textarea
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                aria-label={t("tailor.cvText")}
                placeholder={t("tailor.cvPlaceholder")}
                className="min-h-48 flex-1 border-[3px] border-ink bg-field p-3"
              />
            )}
            <PixelButton onClick={lockResume}>{t("tailor.addCv")}</PixelButton>
          </InputSlot>
        </div>

        {error ? (
          <p role="alert" className="mt-6 border-[3px] border-danger bg-paper p-4 text-danger">
            {error}
          </p>
        ) : null}

        <AnimatePresence>
          {jobLocked && resumeLocked && !written ? (
            <motion.section
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              aria-label={t("tailor.request")}
              className="mt-8 border-[3px] border-ink bg-paper p-6"
            >
              <div className="flex items-start gap-4">
                <Mascot mood={busy === "write" ? "thinking" : "happy"} size={64} />
                <div className="flex-1 space-y-4">
                  <PixelButton
                    onClick={() => void write(SUGGESTION)}
                    disabled={busy !== null}
                    icon="sparkle"
                    className="max-w-full"
                    faceClassName="whitespace-normal text-left"
                  >
                    {busy === "write" ? (
                      <WorkingLine lines={[t("wait.write.1"), t("wait.write.3"), t("wait.write.4"), t("wait.write.5"), t("wait.write.6")]} />
                    ) : (
                      SUGGESTION
                    )}
                  </PixelButton>
                  <form
                    className="flex flex-col gap-3 sm:flex-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (prompt.trim()) void write(prompt.trim());
                    }}
                  >
                    <input
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      aria-label={t("tailor.own")}
                      placeholder={t("tailor.ownPlaceholder")}
                      className="flex-1 border-[3px] border-ink bg-field px-3 py-2"
                    />
                    <PixelButton type="submit" variant="secondary" disabled={busy !== null || !prompt.trim()}>
                      {t("common.send")}
                    </PixelButton>
                  </form>
                </div>
              </div>
            </motion.section>
          ) : null}
        </AnimatePresence>

        {written ? (
          <section aria-label={t("tailor.result")} className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="space-y-6">
              <WrittenReport written={written} />
              <SaveBar
                draft={written.resume}
                contact={written.contact}
                source="tailored"
                targetJobId={jobId}
                askConsent={!consented}
                look={look}
              />
              <form
                className="flex flex-col gap-3 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (prompt.trim()) void write(prompt.trim());
                }}
              >
                <input
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  aria-label={t("tailor.again")}
                  placeholder={t("tailor.againPlaceholder")}
                  className="flex-1 border-[3px] border-ink bg-field px-3 py-2"
                />
                <PixelButton type="submit" variant="secondary" disabled={busy !== null || !prompt.trim()}>
                  {busy === "write" ? t("tailor.writingShort") : t("tailor.rewrite")}
                </PixelButton>
              </form>
            </div>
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
          </section>
        ) : null}
      </div>
    </main>
  );
}
