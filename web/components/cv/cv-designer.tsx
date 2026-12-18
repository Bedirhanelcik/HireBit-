"use client";

/**
 * The resume with its look controls: template and resume language. Both are
 * applied instantly by code; no AI call.
 */

import { useState } from "react";

import { CvPreview } from "@/components/cv/cv-preview";
import { MiniCv } from "@/components/cv/mini-cv";
import { PixelButton } from "@/components/pixel/pixel-button";
import { WorkingLine } from "@/components/pixel/working-line";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Contact, DraftResume } from "@/lib/cv/types";
import { DEFAULT_TEMPLATE, RESUME_LANGUAGES, TEMPLATES, templateName, type CvTemplate } from "@/lib/cv/templates";
import { playSound } from "@/lib/sound/sound-manager";

export interface CvLook {
  template: CvTemplate;
  language: string;
}

export function useCvLook(): [CvLook, (look: CvLook) => void] {
  const locale = useLocale();
  const [look, setLook] = useState<CvLook>({ template: DEFAULT_TEMPLATE, language: locale });
  return [look, setLook];
}

/** A template choice: the real page in miniature, with its name. */
export function TemplateSwatch({ template, selected, onClick }: { template: CvTemplate; selected?: boolean; onClick?: () => void }) {
  const locale = useLocale();
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      onPointerEnter={() => playSound("hover")}
      className="w-[6.75rem] shrink-0 border-[3px] border-ink bg-paper p-1.5 text-left transition-transform hover:-translate-y-1 aria-pressed:-translate-y-1 aria-pressed:border-primary aria-pressed:bg-primary-soft"
    >
      <span className="block border border-ink/20">
        <MiniCv templateId={template.id} language={locale} scale={0.155} />
      </span>
      <span className="mt-1 block truncate font-pixel text-xs">{templateName(template, locale)}</span>
    </button>
  );
}

export function CvDesigner({
  draft,
  contact,
  highlight,
  look,
  onLook,
  onTranslate,
}: {
  draft: DraftResume | null;
  contact: Contact;
  highlight?: boolean;
  look: CvLook;
  onLook: (look: CvLook) => void;
  /** Rewrites the sentences in another language; resolves to an error message or null. */
  onTranslate?: (language: string) => Promise<string | null>;
}) {
  const t = useT();
  const locale = useLocale();
  // The language the sentences are written in: the site's, until translated.
  const [textLanguage, setTextLanguage] = useState<string>(locale);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const languageName = RESUME_LANGUAGES.find((l) => l.code === look.language)?.name ?? look.language;
  const canTranslate = Boolean(onTranslate && draft && look.language !== textLanguage);

  async function translate() {
    if (!onTranslate) return;
    setTranslating(true);
    setTranslateError(null);
    const error = await onTranslate(look.language);
    setTranslating(false);
    if (error === null) {
      setTextLanguage(look.language);
      playSound("ding");
    } else setTranslateError(error || t("tpl.translateFailed"));
  }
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
      <div role="group" aria-label={t("tpl.title")} className="flex gap-3 overflow-x-auto px-1 pb-3 pt-2">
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
      {canTranslate ? (
        <div className="flex flex-wrap items-center gap-3 border-[3px] border-dashed border-primary bg-primary-soft p-3">
          <p className="min-w-0 flex-1 text-sm">
            {translating ? (
              <WorkingLine lines={[t("tpl.translating", { lang: languageName }), t("wait.write.4"), t("wait.write.6")]} />
            ) : (
              t("tpl.translateAsk", { lang: languageName })
            )}
          </p>
          <PixelButton size="sm" icon="sparkle" onClick={() => void translate()} disabled={translating}>
            {t("tpl.translate")}
          </PixelButton>
          {translateError ? (
            <p role="alert" className="basis-full text-sm text-danger">
              {translateError}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted">{t("tpl.translateNote")}</p>
      )}
      <CvPreview draft={draft} contact={contact} highlight={highlight} template={look.template} language={look.language} />
    </div>
  );
}
