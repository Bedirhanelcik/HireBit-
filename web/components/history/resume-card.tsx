"use client";

/**
 * A saved resume as a closed card (date, title, source). Opening it unfolds
 * the detail: the text, PDF, apply with it, tailor it, delete.
 */

import { motion } from "motion/react";
import { useState } from "react";

import { PixelDialog } from "@/components/ats/pixel-dialog";
import { CvPreview } from "@/components/cv/cv-preview";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import type { SavedResume } from "@/lib/ats/types";
import { structuredToDraft } from "@/lib/cv/draft";
import { DEFAULT_TEMPLATE } from "@/lib/cv/templates";
import { useReducedMotion } from "@/lib/motion";
import { useLocale, useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import { playSound } from "@/lib/sound/sound-manager";

const date = (iso: string, locale: string) =>
  new Date(iso).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "long", year: "numeric" });

export function ResumeCard({ resume, onDelete }: { resume: SavedResume; onDelete: () => void }) {
  const t = useT();
  const locale = useLocale();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState<ReturnType<typeof structuredToDraft>>(null);
  const [pdf, setPdf] = useState<"idle" | "making" | "failed">("idle");

  async function downloadPdf() {
    if (!page) {
      window.print();
      return;
    }
    setPdf("making");
    try {
      const { canDownloadPdf, downloadResumePdf } = await import("@/lib/cv/pdf");
      if (!canDownloadPdf(locale)) window.print();
      else await downloadResumePdf({ ...page, template: DEFAULT_TEMPLATE, language: locale });
      setPdf("idle");
    } catch {
      setPdf("failed");
    }
  }

  async function openDetail() {
    playSound("drop");
    setOpen(true);
    if (text !== null) return;
    const body = await fetch(`/api/ats/resumes/${resume.id}`)
      .then((r) => r.json())
      .catch(() => null);
    if (body?.ok) {
      setText(body.text);
      setPage(structuredToDraft(body.structured));
    } else setFailed(true);
  }

  const kind = resume.source ?? "uploaded";
  const source = ["created", "uploaded", "tailored"].includes(kind) ? t(`history.src.${kind}` as MessageKey) : kind;
  return (
    <>
      <button
        type="button"
        onClick={() => void openDetail()}
        onPointerEnter={() => playSound("hover")}
        aria-label={t("history.open", { title: resume.title })}
        className="group block h-full w-full text-left"
      >
        <PixelCard innerClassName="flex h-full items-start gap-3 bg-paper p-5 transition-transform group-hover:-translate-y-1 group-focus-visible:-translate-y-1">
          <PixelIcon name="cv" size={36} />
          <div className="min-w-0">
            <p className="truncate font-pixel text-xl">{resume.title}</p>
            <p className="text-sm text-muted">
              {date(resume.createdAt, locale)} · <span className="text-primary">{source}</span>
            </p>
          </div>
        </PixelCard>
      </button>

      <PixelDialog open={open} onClose={() => setOpen(false)} label={resume.title} className="w-[min(48rem,calc(100vw-2rem))]">
        <motion.div
          initial={reduced ? { opacity: 0 } : { opacity: 0, scaleY: 0.1, scaleX: 0.6 }}
          animate={{ opacity: 1, scaleY: 1, scaleX: 1 }}
          transition={reduced ? { duration: 0.15 } : { type: "spring", stiffness: 380, damping: 28 }}
          style={{ originY: 0 }}
        >
          <PixelCard innerClassName="flex max-h-[85dvh] flex-col gap-4 bg-paper p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-pixel text-2xl">{resume.title}</p>
                <p className="text-sm text-muted">
                  {date(resume.createdAt, locale)} · {source}
                </p>
              </div>
              <button type="button" aria-label={t("common.close")} onClick={() => setOpen(false)} className="grid size-10 place-items-center border-[3px] border-ink">
                <PixelIcon name="close" size={18} />
              </button>
            </div>
            <div className={page ? "min-h-40 flex-1 overflow-y-auto" : "print-area cv-paper min-h-40 flex-1 overflow-y-auto border-[3px] border-ink bg-white p-5"}>
              {page ? (
                <CvPreview draft={page.draft} contact={page.contact} template={DEFAULT_TEMPLATE} language={locale} />
              ) : text !== null ? (
                <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed">{text || t("history.noText")}</pre>
              ) : failed ? (
                <p className="text-danger">{t("history.openFailed")}</p>
              ) : (
                <p className="text-muted">{t("history.opening")}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <PixelButton size="sm" iconLeft="cv" onClick={() => void downloadPdf()} disabled={!text || pdf === "making"}>
                {pdf === "making" ? t("save.pdfMaking") : t("history.pdf")}
              </PixelButton>
              <PixelButton size="sm" variant="secondary" href={`/ats-simulasyonu?cv=${resume.id}`}>
                {t("history.applyWith")}
              </PixelButton>
              <PixelButton size="sm" variant="secondary" href="/cv-olustur/ilana-gore">
                {t("history.tailor")}
              </PixelButton>
              <PixelButton
                size="sm"
                variant="danger"
                iconLeft="trash"
                sound={null}
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
                aria-label={t("history.deleteCv", { title: resume.title })}
              >
                {t("history.delete")}
              </PixelButton>
            </div>
          </PixelCard>
        </motion.div>
      </PixelDialog>
    </>
  );
}
