"use client";

/** Save to "CV'lerim", or print to PDF. Consent is asked once. */

import { useState } from "react";

import { ConsentCheckbox } from "@/components/identity/consent-checkbox";
import { PixelButton } from "@/components/pixel/pixel-button";
import type { Contact, DraftResume, ResumeSource } from "@/lib/cv/types";
import { playSound } from "@/lib/sound/sound-manager";

export function SaveBar({
  draft,
  contact,
  source,
  targetJobId,
  askConsent,
}: {
  draft: DraftResume;
  contact: Contact;
  source: ResumeSource;
  targetJobId?: string | null;
  askConsent: boolean;
}) {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    setState("saving");
    const title = `${contact.full_name ? `${contact.full_name} · ` : ""}${{ created: "Oluşturuldu", uploaded: "Düzenlendi", tailored: "İlana göre" }[source]}`;
    try {
      const response = await fetch("/api/cv/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draft, contact, source, title, targetJobId: targetJobId ?? null, consent }),
      });
      const body = await response.json();
      if (body.ok) {
        playSound("ding");
        setState("saved");
        setMessage("Kaydedildi! CV'lerim sayfasında bulabilirsin.");
      } else {
        setState("failed");
        setMessage(body.message ?? "Kaydedilemedi.");
      }
    } catch {
      setState("failed");
      setMessage("Sunucuya ulaşılamadı.");
    }
  }

  return (
    <div className="space-y-4">
      {askConsent && state !== "saved" ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
      <div className="flex flex-wrap gap-3">
        <PixelButton onClick={() => void save()} disabled={state === "saving" || state === "saved"} iconLeft="check">
          {state === "saving" ? "Kaydediliyor…" : state === "saved" ? "Kaydedildi" : "CV'mi kaydet"}
        </PixelButton>
        <PixelButton variant="secondary" onClick={() => window.print()}>
          PDF indir
        </PixelButton>
        {state === "saved" ? (
          <PixelButton variant="secondary" href="/cvlerim">
            CV&apos;lerime git
          </PixelButton>
        ) : null}
      </div>
      <p role="status" className={state === "failed" ? "text-danger" : "text-muted"}>
        {message}
      </p>
    </div>
  );
}
