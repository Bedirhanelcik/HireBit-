/** Interface labels for what the scorer reports in English codes. Turkish first, English for the English interface. */

import type { Factor } from "@/lib/ats/types";

export const FACTOR_LABELS: Record<string, string> = {
  required_skills: "Zorunlu beceriler",
  preferred_skills: "Tercih edilen beceriler",
  experience_years: "Deneyim yılı",
  education: "Eğitim",
  keywords: "Anahtar kelimeler",
  format: "Format",
};

export function factorLabel(factor: Pick<Factor, "key" | "label">, locale = "tr"): string {
  return (locale === "tr" ? FACTOR_LABELS : FACTOR_LABELS_EN)[factor.key] ?? factor.label;
}

export const FACTOR_LABELS_EN: Record<string, string> = {
  required_skills: "Required skills",
  preferred_skills: "Preferred skills",
  experience_years: "Years of experience",
  education: "Education",
  keywords: "Keywords",
  format: "Format",
};

export const WORK_MODE: Record<string, string> = {
  remote: "Uzaktan",
  hybrid: "Hibrit",
  onsite: "Ofiste",
  on_site: "Ofiste",
};

export const SENIORITY: Record<string, string> = {
  intern: "Stajyer",
  junior: "Yeni başlayan",
  mid: "Orta seviye",
  senior: "Kıdemli",
  lead: "Lider",
};

export const EDUCATION: Record<string, string> = {
  high_school: "Lise",
  associate: "Ön lisans",
  bachelor: "Lisans",
  master: "Yüksek lisans",
  phd: "Doktora",
};

const WORK_MODE_EN: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On site", on_site: "On site" };
const SENIORITY_EN: Record<string, string> = { intern: "Intern", junior: "Junior", mid: "Mid-level", senior: "Senior", lead: "Lead" };
const EDUCATION_EN: Record<string, string> = {
  high_school: "High school",
  associate: "Associate degree",
  bachelor: "Bachelor's",
  master: "Master's",
  phd: "PhD",
};

/** The three label tables in the interface language. */
export function jobLabels(locale: string) {
  return locale === "tr"
    ? { workMode: WORK_MODE, seniority: SENIORITY, education: EDUCATION, factors: FACTOR_LABELS }
    : { workMode: WORK_MODE_EN, seniority: SENIORITY_EN, education: EDUCATION_EN, factors: FACTOR_LABELS_EN };
}

/** Ring colour: hue 0 (red) to 130 (green), as the skill asks. */
export function scoreHue(score: number): number {
  return Math.round((Math.max(0, Math.min(100, score)) / 100) * 130);
}

export const LOW_SCORE = 50;
