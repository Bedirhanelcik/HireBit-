"use client";

import { CvPreview } from "@/components/cv/cv-preview";
import { SAMPLE_CONTACT, sampleDraft } from "@/lib/cv/sample";
import { templateById } from "@/lib/cv/templates";

/** The sample resume, scaled down: for the film and the showcase. */
export function MiniCv({ templateId, language, scale = 0.42 }: { templateId: string; language: string; scale?: number }) {
  return (
    <div className="relative overflow-hidden" style={{ width: 600 * scale, height: 780 * scale }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: 600, transform: `scale(${scale})` }}>
        <CvPreview
          draft={sampleDraft(language === "tr" ? "tr" : "en")}
          contact={SAMPLE_CONTACT}
          template={templateById(templateId)}
          language={language}
          className="min-h-[780px]"
        />
      </div>
    </div>
  );
}
