"use client";

/**
 * The site assistant, bottom right on every page. Questions go to the agent
 * team; the Orchestrator picks the agents. Questions about the site itself are
 * answered by code, without a model call.
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { Mascot } from "@/components/pixel/mascot";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { isSiteQuestion } from "@/lib/assistant/site-question";
import { useT } from "@/lib/i18n/client";
import { errorText } from "@/lib/i18n/errors";
import type { MessageKey } from "@/lib/i18n/messages";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

interface Line {
  from: "bot" | "user";
  text: string;
  note?: string;
}

const SUGGESTIONS: MessageKey[] = ["bot.suggest1", "bot.suggest2", "bot.suggest3"];

export function Assistant() {
  const t = useT();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const log = useRef<HTMLOListElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [lines, busy]);

  useEffect(() => {
    if (!open) return;
    field.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    playSound("click");
    setInput("");
    setLines((l) => [...l, { from: "user", text }]);
    if (text === t("bot.suggest3") || isSiteQuestion(text)) {
      setLines((l) => [...l, { from: "bot", text: t("bot.site") }]);
      return;
    }
    setBusy(true);
    const body = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: text, threadId }),
    })
      .then((r) => r.json())
      .catch(() => null);
    setBusy(false);
    if (!body?.ok || !body.answer) {
      playSound("bonk");
      setLines((l) => [...l, { from: "bot", text: errorText(body, t("bot.error")) }]);
      return;
    }
    playSound("ding");
    setThreadId(body.threadId);
    const notes = [
      body.plan?.length ? t("bot.plan", { list: body.plan.join(", ") }) : null,
      body.sources?.length ? `${t("bot.sources")}: ${body.sources.join(", ")}` : null,
    ].filter(Boolean);
    setLines((l) => [...l, { from: "bot", text: body.answer, note: notes.join(" · ") || undefined }]);
  }

  return (
    <div className="fixed bottom-4 right-4 z-[85] flex flex-col items-end gap-3 print:hidden">
      <AnimatePresence>
        {open ? (
          <motion.section
            role="dialog"
            aria-label={t("bot.title")}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            style={{ originX: 1, originY: 1 }}
            className="flex h-[min(34rem,calc(100dvh-7rem))] w-[min(24rem,calc(100vw-2rem))] flex-col border-[3px] border-ink bg-paper shadow-[6px_6px_0_0_var(--color-ink)]"
          >
            <header className="flex items-center justify-between border-b-[3px] border-ink bg-primary px-3 py-2 text-snow">
              <span className="flex items-center gap-2 font-pixel text-lg">
                <Mascot size={28} idle={false} label="" mood="happy" />
                {t("bot.title")}
              </span>
              <button type="button" aria-label={t("bot.close")} onClick={() => setOpen(false)} className="grid size-8 place-items-center">
                <PixelIcon name="close" size={16} />
              </button>
            </header>
            <ol ref={log} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
              <li className="flex items-start gap-2">
                <Mascot size={28} idle={false} label="" />
                <p className="border-[3px] border-ink bg-primary-soft p-2">{t("bot.hello")}</p>
              </li>
              {lines.map((line, i) => (
                <li key={i} className={cn("flex", line.from === "user" ? "justify-end" : "items-start gap-2")}>
                  {line.from === "bot" ? <Mascot size={28} idle={false} label="" /> : null}
                  <div className={cn("max-w-[85%] border-[3px] border-ink p-2", line.from === "user" ? "bg-ink text-paper" : "bg-primary-soft")}>
                    <p className="whitespace-pre-line">{line.text}</p>
                    {line.note ? <p className="mt-1 text-xs text-muted">{line.note}</p> : null}
                  </div>
                </li>
              ))}
              {busy ? (
                <li className="flex items-center gap-2 text-muted">
                  <Mascot size={28} mood="thinking" label="" /> {t("bot.thinking")}
                </li>
              ) : null}
            </ol>
            {lines.length === 0 ? (
              <div className="flex flex-wrap gap-2 px-3 pb-2">
                {SUGGESTIONS.map((key) => (
                  <button key={key} type="button" onClick={() => void ask(t(key))} className="border-2 border-ink px-2 py-0.5 text-xs hover:bg-primary-soft">
                    {t(key)}
                  </button>
                ))}
              </div>
            ) : null}
            <form
              className="flex gap-2 border-t-[3px] border-ink p-2"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(input);
              }}
            >
              <input
                ref={field}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label={t("bot.placeholder")}
                placeholder={t("bot.placeholder")}
                className="min-w-0 flex-1 border-[3px] border-ink bg-field px-2 py-1.5"
              />
              <button type="submit" disabled={busy || !input.trim()} aria-label={t("bot.send")} className="grid size-10 place-items-center border-[3px] border-ink bg-primary text-snow disabled:opacity-50">
                <PixelIcon name="arrowRight" size={18} />
              </button>
            </form>
          </motion.section>
        ) : null}
      </AnimatePresence>
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? t("bot.close") : t("bot.open")}
        title={t("bot.open")}
        onClick={() => {
          playSound(open ? "unpop" : "pop");
          setOpen((v) => !v);
        }}
        className="px-clip grid size-14 place-items-center border-[3px] border-ink bg-primary text-snow transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
      >
        {open ? <PixelIcon name="close" size={22} /> : <PixelIcon name="chat" size={26} />}
      </button>
    </div>
  );
}
