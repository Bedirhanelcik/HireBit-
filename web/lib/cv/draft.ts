/** Turning the Writer's draft into the stored resume shape and into plain text. */

import type { Contact, DraftResume } from "@/lib/cv/types";
import { withoutPhoto } from "@/lib/cv/photo";

export const COMPETENCY_LABELS: Record<string, string> = {
  communication: "İletişim",
  teamwork: "Takım çalışması",
  problem_solving: "Problem çözme",
  leadership: "Liderlik",
  adaptability: "Uyum",
};

const range = (start: string | null, end: string | null) => [start, end].filter(Boolean).join(" – ");

/** The structure the scorers read (StructuredResume), from a draft. */
export function draftToStructured(draft: DraftResume, contact: Contact) {
  return {
    contact: { linkedin_url: null, github_url: null, website_url: null, ...withoutPhoto(contact) },
    summary: draft.summary?.text ?? null,
    experience: draft.experience.map((e) => ({
      title: e.title,
      company: e.company,
      location: null,
      start_date: e.start_date,
      end_date: e.end_date,
      is_current: false,
      bullets: e.bullets.map((b) => b.text),
    })),
    education: draft.education.map((e) => ({ ...e, grade: null })),
    projects: draft.projects.map((p) => ({ name: p.name, description: null, url: null, bullets: p.bullets.map((b) => b.text) })),
    skills: draft.skills.map((s) => ({ name: s.name, evidence: null, level_hint: null })),
    certifications: draft.certifications.map((c) => ({ name: c.text, issuer: null, issued_date: null })),
    languages: draft.languages.map((l) => l.text),
    unresolved_terms: [],
  };
}

type Stored = {
  contact?: Partial<Record<"full_name" | "email" | "phone" | "location", string | null>>;
  summary?: string | null;
  experience?: { title?: string | null; company?: string | null; start_date?: string | null; end_date?: string | null; bullets?: string[] }[];
  education?: { institution?: string | null; degree?: string | null; field_of_study?: string | null; start_date?: string | null; end_date?: string | null }[];
  projects?: { name?: string | null; description?: string | null; bullets?: string[] }[];
  skills?: { name?: string }[];
  certifications?: { name?: string }[];
  languages?: string[];
};

/** A stored resume (StructuredResume) drawn as a draft again, for the saved-CV view and its PDF. */
export function structuredToDraft(value: unknown): { draft: DraftResume; contact: Contact } | null {
  if (!value || typeof value !== "object") return null;
  const s = value as Stored;
  const line = (text: string) => ({ text, source_ids: [] });
  const lines = (items: (string | null | undefined)[] | undefined) => (items ?? []).filter((x): x is string => Boolean(x)).map(line);
  return {
    contact: {
      full_name: s.contact?.full_name ?? null,
      email: s.contact?.email ?? null,
      phone: s.contact?.phone ?? null,
      location: s.contact?.location ?? null,
    },
    draft: {
      headline: null,
      summary: s.summary ? line(s.summary) : null,
      experience: (s.experience ?? []).map((e) => ({
        title: e.title ?? "",
        company: e.company ?? null,
        start_date: e.start_date ?? null,
        end_date: e.end_date ?? null,
        bullets: lines(e.bullets),
      })),
      education: (s.education ?? []).map((e) => ({
        institution: e.institution ?? "",
        degree: e.degree ?? null,
        field_of_study: e.field_of_study ?? null,
        start_date: e.start_date ?? null,
        end_date: e.end_date ?? null,
      })),
      projects: (s.projects ?? []).map((p) => ({ name: p.name ?? null, bullets: lines(p.bullets?.length ? p.bullets : [p.description]) })),
      skills: (s.skills ?? []).filter((k) => k.name).map((k) => ({ name: k.name! })),
      certifications: lines((s.certifications ?? []).map((c) => c.name)),
      languages: lines(s.languages),
      changes: [],
    },
  };
}

/** The resume as text, in reading order: what the agents read next time. */
export function draftToText(draft: DraftResume, contact: Contact): string {
  const lines: string[] = [];
  const push = (...items: (string | null | undefined)[]) => lines.push(...(items.filter(Boolean) as string[]));
  push(contact.full_name, [contact.email, contact.phone, contact.location].filter(Boolean).join(" · "));
  push(draft.headline?.text, draft.summary?.text);
  if (draft.experience.length) {
    push("", "DENEYİM");
    for (const e of draft.experience) {
      push([e.title, e.company].filter(Boolean).join(", ") + (range(e.start_date, e.end_date) ? ` (${range(e.start_date, e.end_date)})` : ""));
      e.bullets.forEach((b) => push(`- ${b.text}`));
    }
  }
  if (draft.projects.length) {
    push("", "PROJELER");
    for (const p of draft.projects) {
      push(p.name);
      p.bullets.forEach((b) => push(`- ${b.text}`));
    }
  }
  if (draft.education.length) {
    push("", "EĞİTİM");
    for (const e of draft.education)
      push([e.institution, [e.degree, e.field_of_study].filter(Boolean).join(", ")].filter(Boolean).join(" — ") + (range(e.start_date, e.end_date) ? ` (${range(e.start_date, e.end_date)})` : ""));
  }
  if (draft.skills.length) push("", "BECERİLER", draft.skills.map((s) => s.name).join(", "));
  if (draft.certifications.length) push("", "SERTİFİKALAR", ...draft.certifications.map((c) => c.text));
  if (draft.languages.length) push("", "DİLLER", draft.languages.map((l) => l.text).join(", "));
  return lines.join("\n").trim();
}

export function emptyDraft(): DraftResume {
  return {
    headline: null,
    summary: null,
    experience: [],
    education: [],
    projects: [],
    skills: [],
    certifications: [],
    languages: [],
    changes: [],
  };
}
