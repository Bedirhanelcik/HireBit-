"use client";

import { CvPreview } from "@/components/cv/cv-preview";
import { SAMPLE_CONTACT, sampleDraft } from "@/lib/cv/sample";
import { templateById } from "@/lib/cv/templates";

/** A4 page drawn at 600px wide, then scaled. */
export const PAGE_WIDTH = 600;
export const PAGE_HEIGHT = 848;

/** The sample resume as a real page, scaled down: for the film, the showcase and the template picker. */
export function MiniCv({
  templateId,
  language,
  scale = 0.42,
  className,
}: {
  templateId: string;
  language: string;
  scale?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={className ? `relative overflow-hidden ${className}` : "relative overflow-hidden"}
      style={{ width: PAGE_WIDTH * scale, height: PAGE_HEIGHT * scale }}
    >
      {/* CSS zoom, not a scale transform: text is laid out at the small size and
          stays sharp, where a scaled bitmap blurs (worst inside a moving strip). */}
      <div className="pointer-events-none absolute left-0 top-0 select-none" style={{ width: PAGE_WIDTH, zoom: scale }}>
        <CvPreview
          draft={sampleDraft(language === "tr" ? "tr" : "en")}
          contact={SAMPLE_CONTACT}
          template={templateById(templateId)}
          language={language}
          printable={false}
          className="h-[848px] shadow-none"
        />
      </div>
    </div>
  );
}
