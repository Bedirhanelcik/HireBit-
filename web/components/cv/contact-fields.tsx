"use client";

/** Contact details are typed by the user and added by code: the Writer never sees them. */

import { useId, useState } from "react";

import { PixelIcon } from "@/components/pixel/pixel-icon";
import { PHOTO_TYPES, readPhoto } from "@/lib/cv/photo";
import type { Contact } from "@/lib/cv/types";
import { useT } from "@/lib/i18n/client";

const FIELDS: { key: "full_name" | "email" | "phone" | "location"; type: string; auto: string }[] = [
  { key: "full_name", type: "text", auto: "name" },
  { key: "email", type: "email", auto: "email" },
  { key: "phone", type: "tel", auto: "tel" },
  { key: "location", type: "text", auto: "address-level2" },
];

export function ContactFields({ value, onChange }: { value: Contact; onChange: (contact: Contact) => void }) {
  const t = useT();
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-pixel text-lg">{t("contact.legend")}</legend>
      {FIELDS.map((field) => (
        <label key={field.key} className="text-sm">
          {t(`contact.${field.key}`)}
          <input
            type={field.type}
            autoComplete={field.auto}
            value={value[field.key] ?? ""}
            onChange={(e) => onChange({ ...value, [field.key]: e.target.value || null })}
            className="mt-1 w-full border-[3px] border-ink bg-field px-3 py-2"
          />
        </label>
      ))}
      <PhotoField photo={value.photo ?? null} onChange={(photo) => onChange({ ...value, photo })} />
    </fieldset>
  );
}

function PhotoField({ photo, onChange }: { photo: string | null; onChange: (photo: string | null) => void }) {
  const t = useT();
  const id = useId();
  const [error, setError] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function take(file: File | undefined) {
    if (!file) return;
    try {
      onChange(await readPhoto(file));
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <div className="sm:col-span-2">
      <p className="text-sm">{t("contact.photo")}</p>
      <div
        className={
          dragging
            ? "mt-1 flex items-center gap-4 border-[3px] border-dashed border-primary bg-primary-soft p-3"
            : "mt-1 flex items-center gap-4 border-[3px] border-dashed border-ink/50 p-3"
        }
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void take(e.dataTransfer.files[0]);
        }}
      >
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden border-[3px] border-ink bg-field">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local data URL
            <img src={photo} alt="" className="size-full object-cover" />
          ) : (
            <PixelIcon name="upload" size={24} className="text-muted" />
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            <label htmlFor={id} className="border-[3px] border-ink bg-paper px-3 py-1 font-pixel text-base hover:bg-primary-soft focus-within:outline-3 focus-within:outline-primary">
              {photo ? t("contact.photoChange") : t("contact.photoChoose")}
            </label>
            <input
              id={id}
              type="file"
              accept={PHOTO_TYPES}
              className="sr-only"
              onChange={(e) => {
                void take(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {photo ? (
              <button type="button" onClick={() => onChange(null)} className="px-2 text-sm underline underline-offset-4">
                {t("contact.photoRemove")}
              </button>
            ) : null}
          </div>
          <p className={error ? "text-xs text-danger" : "text-xs text-muted"} role={error ? "alert" : undefined}>
            {error ? t("contact.photoError") : t("contact.photoHint")}
          </p>
        </div>
      </div>
    </div>
  );
}
