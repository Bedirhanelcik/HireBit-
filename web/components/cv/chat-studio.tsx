"use client";

/**
 * "Bilgilerim var, AI'ya anlatacağım" (plan 2.2-B): a conversation on the
 * left, the resume taking shape on the right. Type, speak, or attach an old
 * resume; then give commands ("şunu ekle", "daha profesyonel yap").
 *
 * Without a file, everything the user says is kept as their own facts and the
 * Writer rewrites the resume from all of them, with the latest message as the
 * request. With an uploaded resume, each message is a request to improve it.
 * The Critic checks the result every time.
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { ContactFields } from "@/components/cv/contact-fields";
import { CvDesigner, useCvLook } from "@/components/cv/cv-designer";
import { SaveBar } from "@/components/cv/save-bar";
import { WrittenReport } from "@/components/cv/written-report";
import { Mascot } from "@/components/pixel/mascot";
import { WorkingLine } from "@/components/pixel/working-line";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { SceneHeader } from "@/components/scene/scene-header";
import { draftToStructured, draftToText } from "@/lib/cv/draft";
import { withoutPhoto } from "@/lib/cv/photo";
import { runCv } from "@/lib/cv/run";
import { translateResume } from "@/lib/cv/translate";
import { useSpeech } from "@/lib/cv/speech";
import type { Contact, InterviewAnswer, WrittenResume } from "@/lib/cv/types";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import { playSound } from "@/lib/sound/sound-manager";

interface Message {
  from: "bot" | "user";
  text: string;
}

const EMPTY_CONTACT: Contact = { full_name: null, email: null, phone: null, location: null, photo: null };

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

function botReply(written: WrittenResume, t: T): string {
  const parts = [t("chat.updated", { n: written.resume.changes.length })];
  if (written.removed.length) parts.push(t("chat.removed", { n: written.removed.length }));
  if (written.missing_skills.length) parts.push(t("chat.missing", { list: written.missing_skills.slice(0, 4).join(", ") }));
  parts.push(t("chat.more"));
  return parts.join(" ");
}

export function ChatStudio({ consented }: { consented: boolean }) {
  const t = useT();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [jobText, setJobText] = useState("");
  const [showJob, setShowJob] = useState(false);
  const [contact, setContact] = useState<Contact>(EMPTY_CONTACT);
  const [facts, setFacts] = useState<InterviewAnswer[]>([]);
  const [written, setWritten] = useState<WrittenResume | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useCvLook();
  const log = useRef<HTMLOListElement>(null);
  const speech = useSpeech((text) => setInput((current) => (current ? `${current} ${text}` : text)));

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send() {
    const text = input.trim();
    if (!text && !file) return;
    playSound("click");
    const said = text || t("chat.attached", { name: file?.name ?? "" });
    setMessages((m) => [...m, { from: "user", text: said }]);
    setInput("");
    setBusy(true);

    const contactJson = JSON.stringify(withoutPhoto(contact));
    let result;
    // With a file, the Writer improves that resume. Without one, everything the
    // user has said stays a fact, so a later command cannot lose an earlier
    // detail; the latest message is also the request.
    if (file || (written && !facts.length)) {
      result = await runCv({
        mode: "improve",
        question: text || t("chat.improveDefault"),
        threadId,
        resumeFile: !written ? file : null,
        resumeStructured: written ? JSON.stringify(draftToStructured(written.resume, { ...written.contact, ...contact })) : null,
        resumeText: written ? draftToText(written.resume, contact) : null,
        jobText: jobText.trim() || null,
      });
      if (result.ok && result.written) setFacts([]);
    } else {
      const next = [...facts, { question: t("chat.tellYourself"), answer: text, kind: "fact" as const }];
      setFacts(next);
      result = await runCv({
        mode: "create",
        question: text,
        threadId,
        answers: JSON.stringify(next),
        contact: contactJson,
        jobText: jobText.trim() || null,
      });
    }
    setBusy(false);
    setFile(null);

    if (!result.ok || !result.written) {
      playSound("bonk");
      setMessages((m) => [...m, { from: "bot", text: result.ok ? t("chat.cantConvert") : result.message }]);
      return;
    }
    playSound("ding");
    setThreadId(result.threadId);
    // Contact fields stay the user's: the reply's copy is the one they typed.
    setWritten({ ...result.written, contact: { ...result.written.contact, ...stripEmpty(contact) } });
    setMessages((m) => [...m, { from: "bot", text: botReply(result.written!, t) }]);
  }

  const shownContact = { ...(written?.contact ?? EMPTY_CONTACT), ...stripEmpty(contact) };

  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 pb-32 sm:px-6 lg:grid-cols-2">
        <section aria-label={t("chat.section")} className="flex min-h-[70dvh] flex-col border-[3px] border-ink bg-paper">
          <h1 className="border-b-[3px] border-ink p-4 text-2xl font-bold">{t("chat.title")}</h1>
          <ol ref={log} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
            <AnimatePresence initial={false}>
              {[{ from: "bot" as const, text: t("chat.first") }, ...messages].map((message, i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={message.from === "bot" ? "flex items-start gap-2" : "flex justify-end"}
                >
                  {message.from === "bot" ? <Mascot size={36} idle={false} label="" /> : null}
                  <p className={message.from === "bot" ? "max-w-[85%] border-[3px] border-ink bg-primary-soft p-3" : "max-w-[85%] border-[3px] border-ink bg-ink p-3 text-paper"}>
                    {message.text}
                  </p>
                </motion.li>
              ))}
              {busy ? (
                <motion.li key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 text-muted">
                  <Mascot size={36} mood="thinking" label="" />
                  <WorkingLine lines={[t("wait.write.1"), t("wait.write.3"), t("wait.write.4"), t("wait.write.5"), t("wait.write.6")]} />
                </motion.li>
              ) : null}
            </AnimatePresence>
          </ol>
          <div className="space-y-3 border-t-[3px] border-ink p-4">
            {showJob ? (
              <textarea
                value={jobText}
                onChange={(e) => setJobText(e.target.value)}
                aria-label={t("chat.jobLabel")}
                placeholder={t("chat.jobPlaceholder")}
                className="h-24 w-full border-[3px] border-ink bg-field p-2"
              />
            ) : null}
            {file ? (
              <p className="flex items-center gap-2 text-sm">
                <PixelIcon name="cv" size={16} /> {file.name}
                <button type="button" className="underline" onClick={() => setFile(null)}>
                  {t("chat.remove")}
                </button>
              </p>
            ) : null}
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={2}
                aria-label={t("chat.message")}
                placeholder={written ? t("chat.placeholderAfter") : t("chat.placeholder")}
                className="min-h-12 min-w-0 basis-full flex-1 resize-none border-[3px] border-ink bg-field p-2 sm:basis-auto"
              />
              <label className="grid size-12 cursor-pointer place-items-center border-[3px] border-ink bg-paper hover:bg-primary-soft" title={t("chat.attach")}>
                <input type="file" accept=".pdf,.docx,image/png,image/jpeg,image/webp" className="sr-only" aria-label={t("chat.attach")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <PixelIcon name="upload" size={20} />
              </label>
              {speech.supported ? (
                <button
                  type="button"
                  aria-pressed={speech.listening}
                  aria-label={speech.listening ? t("chat.stopListening") : t("chat.speak")}
                  onClick={speech.toggle}
                  className="grid size-12 place-items-center border-[3px] border-ink bg-paper aria-pressed:bg-score-low aria-pressed:text-paper"
                >
                  <PixelIcon name="soundOn" size={20} />
                </button>
              ) : null}
              <PixelButton type="submit" disabled={busy || (!input.trim() && !file)} size="sm" icon="arrowRight">
                {t("common.send")}
              </PixelButton>
            </form>
            <div className="flex flex-wrap gap-4 text-sm">
              <button type="button" className="underline underline-offset-4" onClick={() => setShowJob((v) => !v)}>
                {showJob ? t("chat.hideJob") : t("chat.addJob")}
              </button>
              {!speech.supported ? <span className="text-muted">{t("chat.noSpeech")}</span> : null}
            </div>
          </div>
        </section>

        <section aria-label={t("chat.preview")} className="space-y-6">
          <ContactFields value={contact} onChange={setContact} />
          <CvDesigner
            draft={written?.resume ?? null}
            contact={shownContact}
            highlight={Boolean(written)}
            look={look}
            onLook={setLook}
            onTranslate={async (language) => {
              if (!written) return "";
              const result = await translateResume(written, contact, language, threadId);
              if (!result.ok) return result.message;
              setThreadId(result.threadId);
              setWritten(result.written);
              return null;
            }}
          />
          {written ? (
            <>
              <WrittenReport written={written} />
              <SaveBar draft={written.resume} contact={shownContact} source={facts.length ? "created" : "uploaded"} askConsent={!consented} look={look} />
            </>
          ) : null}
        </section>
      </div>
    </main>
  );
}

function stripEmpty(contact: Contact): Partial<Contact> {
  return Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) as Partial<Contact>;
}
