"use client";

/** A past application; opening it shows its result again from what was stored. */

import { useState } from "react";

import { AtsRing } from "@/components/ats/ats-ring";
import { PixelDialog } from "@/components/ats/pixel-dialog";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { FACTOR_LABELS } from "@/lib/ats/labels";
import type { ApplicationSummary } from "@/lib/ats/types";
import { playSound } from "@/lib/sound/sound-manager";

const date = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

export function ApplicationCard({ application }: { application: ApplicationSummary }) {
  const [open, setOpen] = useState(false);
  const { matched = [], missing = [], factors = [] } = application.breakdown;
  return (
    <>
      <button
        type="button"
        className="group block w-full text-left"
        aria-label={`${application.title} başvurusunun sonucunu aç`}
        onClick={() => {
          playSound("drop");
          setOpen(true);
        }}
      >
        <PixelCard innerClassName="flex items-center justify-between gap-4 bg-paper p-4 transition-transform group-hover:-translate-y-1">
          <div className="min-w-0">
            <p className="truncate font-pixel text-xl">{application.title}</p>
            <p className="text-sm text-muted">
              {application.company} · {date(application.createdAt)}
            </p>
          </div>
          <span className="font-pixel text-3xl">{application.score ?? "–"}</span>
        </PixelCard>
      </button>
      <PixelDialog open={open} onClose={() => setOpen(false)} label={`${application.title} sonucu`}>
        <PixelCard innerClassName="max-h-[85dvh] space-y-5 overflow-y-auto bg-paper p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-pixel text-2xl">{application.title}</p>
              <p className="text-sm text-muted">
                {application.company} · {date(application.createdAt)}
              </p>
            </div>
            <button type="button" aria-label="Kapat" onClick={() => setOpen(false)} className="grid size-10 shrink-0 place-items-center border-[3px] border-ink">
              <PixelIcon name="close" size={18} />
            </button>
          </div>
          {application.score !== null ? <AtsRing score={application.score} size={120} /> : null}
          {factors.length ? (
            <ul className="space-y-1 text-sm">
              {factors.map((factor) => (
                <li key={factor.key} className="flex justify-between border-b border-ink/20 py-1">
                  <span>{FACTOR_LABELS[factor.key] ?? factor.key}</span>
                  <span className="font-pixel">{Math.round(factor.points)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {matched.length ? <p className="text-sm">Eşleşen: {matched.join(", ")}</p> : null}
          {missing.length ? <p className="text-sm text-muted">Eksik: {missing.join(", ")}</p> : null}
          {application.advisorComment ? (
            <p className="border-[3px] border-ink bg-primary-soft p-4">{application.advisorComment}</p>
          ) : null}
        </PixelCard>
      </PixelDialog>
    </>
  );
}
