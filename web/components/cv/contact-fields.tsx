"use client";

/** Contact details are typed by the user and added by code: the Writer never sees them. */

import type { Contact } from "@/lib/cv/types";

const FIELDS: { key: keyof Contact; label: string; type: string; auto: string }[] = [
  { key: "full_name", label: "Ad soyad", type: "text", auto: "name" },
  { key: "email", label: "E-posta", type: "email", auto: "email" },
  { key: "phone", label: "Telefon", type: "tel", auto: "tel" },
  { key: "location", label: "Şehir", type: "text", auto: "address-level2" },
];

export function ContactFields({ value, onChange }: { value: Contact; onChange: (contact: Contact) => void }) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-pixel text-lg">İletişim bilgilerin</legend>
      {FIELDS.map((field) => (
        <label key={field.key} className="text-sm">
          {field.label}
          <input
            type={field.type}
            autoComplete={field.auto}
            value={value[field.key] ?? ""}
            onChange={(e) => onChange({ ...value, [field.key]: e.target.value || null })}
            className="mt-1 w-full border-[3px] border-ink bg-white px-3 py-2"
          />
        </label>
      ))}
    </fieldset>
  );
}
