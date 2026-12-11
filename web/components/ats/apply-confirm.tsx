"use client";

/**
 * The stop before applying: the Advisor's warning when the score is under
 * 50 (plan 2.3), and the one-time consent to keep contact details (plan 4.4).
 */

import { useState } from "react";

import { PixelDialog } from "@/components/ats/pixel-dialog";
import { ConsentCheckbox } from "@/components/identity/consent-checkbox";
import { Mascot } from "@/components/pixel/mascot";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { LOW_SCORE } from "@/lib/ats/labels";
import type { RankedJob } from "@/lib/ats/types";

export function ApplyConfirm({
  job,
  askConsent,
  onCancel,
  onConfirm,
}: {
  job: RankedJob | null;
  askConsent: boolean;
  onCancel: () => void;
  onConfirm: (consent: boolean) => void;
}) {
  const [consent, setConsent] = useState(false);
  const low = job ? job.match.score < LOW_SCORE : false;
  return (
    <PixelDialog open={job !== null} onClose={onCancel} label="Başvuru onayı">
      {job ? (
        <PixelCard frame="glow" innerClassName="scene-dark p-6">
          <div className="flex items-center gap-4">
            <div className="rounded-sm bg-paper p-1">
              <Mascot mood={low ? "worried" : "happy"} size={64} />
            </div>
            <div>
              <p className="font-pixel text-sm text-primary-glow">{low ? "Advisor" : "Başvuru"}</p>
              <h2 className="text-2xl font-bold">{job.structured.title}</h2>
              <p className="text-sm text-muted-dark">{job.company.name}</p>
            </div>
          </div>
          {low ? (
            <p className="mt-5">
              Puanın <strong className="text-score-low">{job.match.score}</strong>. Bu ilan için senden daha uygun
              adaylar olabilir. Yine de başvurmak ister misin?
            </p>
          ) : (
            <p className="mt-5">Bu ilana simülasyon başvurusu yapılacak. Gerçek bir şirkete gönderilmez.</p>
          )}
          {askConsent ? (
            <div className="mt-5 border-t-2 border-night-line pt-5">
              <ConsentCheckbox checked={consent} onChange={setConsent} tone="dark" />
            </div>
          ) : null}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <PixelButton variant="dark" onClick={onCancel}>
              Vazgeç
            </PixelButton>
            <PixelButton variant="darkPrimary" onClick={() => onConfirm(consent)} autoFocus>
              {low ? "Yine de başvur" : "Başvur"}
            </PixelButton>
          </div>
        </PixelCard>
      ) : null}
    </PixelDialog>
  );
}
