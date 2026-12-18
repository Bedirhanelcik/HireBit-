"use client";

/** Save to "CV'lerim", or print to PDF. Consent is asked once. */

import { useState } from "react";

import type { CvLook } from "@/components/cv/cv-designer";
import { ConsentCheckbox } from "@/components/identity/consent-checkbox";
import { PixelButton } from "@/components/pixel/pixel-button";
import type { Contact, DraftResume, ResumeSource } from "@/lib/cv/types";
import { withoutPhoto } from "@/lib/cv/photo";
import { useT } from "@/lib/i18n/client";
import { errorText } from "@/lib/i18n/errors";
import { playSound } from "@/lib/sound/sound-manager";

export function SaveBar({
  draft,
  contact,
  source,
  targetJobId,
  askConsent,
  look,
}: {
  draft: DraftResume;
  contact: Contact;
  source: ResumeSource;
  targetJobId?: string | null;
  askConsent: boolean;
  /** The template and language on screen; the PDF uses the same. */
  look: CvLook;
}) {
  const t = useT();
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pdf, setPdf] = useState<"idle" | "making" | "failed">("idle");

  async function downloadPdf() {
    const { canDownloadPdf, downloadResumePdf } = await import("@/lib/cv/pdf");
    // Scripts the bundled fonts cannot draw go through the print dialog.
    if (!canDownloadPdf(look.language)) {
      window.print();
      return;
    }
    setPdf("making");
    try {
      await downloadResumePdf({ draft, contact, template: look.template, language: look.language });
      playSound("ding");
      setPdf("idle");
    } catch {
      setPdf("failed");
    }
  }

  async function save() {
    setState("saving");
    const title = `${contact.full_name ? `${contact.full_name} · ` : ""}${t(`save.${source}`)}`;
    try {
      const response = await fetch("/api/cv/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draft, contact: withoutPhoto(contact), source, title, targetJobId: targetJobId ?? null, consent }),
      });
      const body = await response.json();
      if (body.ok) {
        playSound("ding");
        setState("saved");
        setMessage(t("save.saved"));
      } else {
        setState("failed");
        setMessage(errorText(body, t("save.failed")));
      }
    } catch {
      setState("failed");
      setMessage(t("common.serverDown"));
    }
  }

  return (
    <div className="space-y-4">
      {askConsent && state !== "saved" ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
      <div className="flex flex-wrap gap-3">
        <PixelButton onClick={() => void save()} disabled={state === "saving" || state === "saved"} iconLeft="check">
          {state === "saving" ? t("save.saving") : state === "saved" ? t("save.done") : t("save.save")}
        </PixelButton>
        <PixelButton variant="secondary" iconLeft="cv" onClick={() => void downloadPdf()} disabled={pdf === "making"}>
          {pdf === "making" ? t("save.pdfMaking") : t("save.pdf")}
        </PixelButton>
        {state === "saved" ? (
          <PixelButton variant="secondary" href="/cvlerim">
            {t("save.go")}
          </PixelButton>
        ) : null}
      </div>
      <p role="status" className={state === "failed" || pdf === "failed" ? "text-danger" : "text-muted"}>
        {pdf === "failed" ? t("save.pdfFailed") : message}
      </p>
    </div>
  );
}
