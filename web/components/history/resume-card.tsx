"use client";

/**
 * A saved resume as a closed card (date, title, source). Opening it unfolds
 * the detail: the text, PDF, apply with it, tailor it, delete.
 */

import { motion } from "motion/react";
import { useState } from "react";

import { PixelDialog } from "@/components/ats/pixel-dialog";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import type { SavedResume } from "@/lib/ats/types";
import { useReducedMotion } from "@/lib/motion";
import { playSound } from "@/lib/sound/sound-manager";

export const SOURCE_LABEL: Record<string, string> = {
  created: "Oluşturuldu",
  uploaded: "Yüklendi",
  tailored: "İlana göre",
};

const date = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

export function ResumeCard({ resume, onDelete }: { resume: SavedResume; onDelete: () => void }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function openDetail() {
    playSound("drop");
    setOpen(true);
    if (text !== null) return;
    const body = await fetch(`/api/ats/resumes/${resume.id}`)
      .then((r) => r.json())
      .catch(() => null);
    if (body?.ok) setText(body.text);
    else setFailed(true);
  }

  const source = SOURCE_LABEL[resume.source ?? "uploaded"];
  return (
    <>
      <button
        type="button"
        onClick={() => void openDetail()}
        onPointerEnter={() => playSound("hover")}
        aria-label={`${resume.title} CV'sini aç`}
        className="group block h-full w-full text-left"
      >
        <PixelCard innerClassName="flex h-full items-start gap-3 bg-paper p-5 transition-transform group-hover:-translate-y-1 group-focus-visible:-translate-y-1">
          <PixelIcon name="cv" size={36} />
          <div className="min-w-0">
            <p className="truncate font-pixel text-xl">{resume.title}</p>
            <p className="text-sm text-muted">
              {date(resume.createdAt)} · <span className="text-primary">{source}</span>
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
                  {date(resume.createdAt)} · {source}
                </p>
              </div>
              <button type="button" aria-label="Kapat" onClick={() => setOpen(false)} className="grid size-10 place-items-center border-[3px] border-ink">
                <PixelIcon name="close" size={18} />
              </button>
            </div>
            <div className="print-area cv-paper min-h-40 flex-1 overflow-y-auto border-[3px] border-ink bg-white p-5">
              {text !== null ? (
                <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed">{text || "Bu CV'nin metni yok."}</pre>
              ) : failed ? (
                <p className="text-danger">CV açılamadı.</p>
              ) : (
                <p className="text-muted">Açılıyor…</p>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <PixelButton size="sm" iconLeft="cv" onClick={() => window.print()} disabled={!text}>
                PDF indir
              </PixelButton>
              <PixelButton size="sm" variant="secondary" href={`/ats-simulasyonu?cv=${resume.id}`}>
                Bu CV ile başvur
              </PixelButton>
              <PixelButton size="sm" variant="secondary" href="/cv-olustur/ilana-gore">
                İlana göre uyarla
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
                aria-label={`${resume.title} CV'sini sil`}
              >
                Sil
              </PixelButton>
            </div>
          </PixelCard>
        </motion.div>
      </PixelDialog>
    </>
  );
}
