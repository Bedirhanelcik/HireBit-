"use client";

/**
 * The resume with its look controls: template and resume language. Both are
 * applied instantly by code; no AI call.
 */

import { useState } from "react";

import { CvPreview } from "@/components/cv/cv-preview";
import { useT } from "@/lib/i18n/client";
import type { Contact, DraftResume } from "@/lib/cv/types";
import { DEFAULT_TEMPLATE, RESUME_LANGUAGES, TEMPLATES, type CvTemplate } from "@/lib/cv/templates";
import { playSound } from "@/lib/sound/sound-manager";

export interface CvLook {
  template: CvTemplate;
  language: string;
}

export function useCvLook(): [CvLook, (look: CvLook) => void] {
  const [look, setLook] = useState<CvLook>({ template: DEFAULT_TEMPLATE, language: "tr" });
  return [look, setLook];
}

export function TemplateSwatch({ template, selected, onClick }: { template: CvTemplate; selected?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      onPointerEnter={() => playSound("hover")}
      className="w-24 shrink-0 border-[3px] border-ink bg-paper p-1.5 text-left transition-transform hover:-translate-y-1 aria-pressed:border-primary aria-pressed:bg-primary-soft"
    >
      <span aria-hidden className="cv-paper block h-20 overflow-hidden border border-ink/20 bg-white p-1.5">
        <span className="block h-1.5 w-12" style={{ backgroundColor: template.accent, marginInline: template.align === "center" ? "auto" : undefined }} />
        <span className="mt-1 block h-0.5 w-16 bg-black/30" style={{ marginInline: template.align === "center" ? "auto" : undefined }} />
        {[0, 1, 2].map((i) => (
          <span key={i} className="mt-1.5 block">
            <span
              className="block h-1 w-10"
              style={
                template.heading === "band"
                  ? { backgroundColor: template.accent, width: "100%" }
                  : template.heading === "side"
                    ? { borderLeft: `3px solid ${template.accent}`, backgroundColor: "#0002" }
                    : { backgroundColor: template.accent }
              }
            />
            <span className="mt-0.5 block h-0.5 w-full bg-black/15" />
            <span className="mt-0.5 block h-0.5 w-4/5 bg-black/15" />
          </span>
        ))}
      </span>
      <span className="mt-1 block truncate font-pixel text-xs">{template.name}</span>
    </button>
  );
}

export function CvDesigner({
  draft,
  contact,
  highlight,
  look,
  onLook,
}: {
  draft: DraftResume | null;
  contact: Contact;
  highlight?: boolean;
  look: CvLook;
  onLook: (look: CvLook) => void;
}) {
  const t = useT();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="font-pixel text-lg">{t("tpl.title")}</p>
        <label className="flex items-center gap-2 text-sm">
          {t("tpl.language")}
          <select
            value={look.language}
            onChange={(e) => {
              playSound("click");
              onLook({ ...look, language: e.target.value });
            }}
            className="border-[3px] border-ink bg-field px-2 py-1"
          >
            {RESUME_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="group" aria-label={t("tpl.title")} className="flex gap-2 overflow-x-auto pb-2">
        {TEMPLATES.map((template) => (
          <TemplateSwatch
            key={template.id}
            template={template}
            selected={template.id === look.template.id}
            onClick={() => {
              playSound("drop");
              onLook({ ...look, template });
            }}
          />
        ))}
      </div>
      <p className="text-xs text-muted">{t("tpl.translateNote")}</p>
      <CvPreview draft={draft} contact={contact} highlight={highlight} template={look.template} language={look.language} />
    </div>
  );
}
