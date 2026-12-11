/** Turkish labels for what the scorer reports in English. */

import type { Factor } from "@/lib/ats/types";

export const FACTOR_LABELS: Record<string, string> = {
  required_skills: "Zorunlu beceriler",
  preferred_skills: "Tercih edilen beceriler",
  experience_years: "Deneyim yılı",
  education: "Eğitim",
  keywords: "Anahtar kelimeler",
  format: "Format",
};

export function factorLabel(factor: Pick<Factor, "key" | "label">): string {
  return FACTOR_LABELS[factor.key] ?? factor.label;
}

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

/** Ring colour: hue 0 (red) to 130 (green), as the skill asks. */
export function scoreHue(score: number): number {
  return Math.round((Math.max(0, Math.min(100, score)) / 100) * 130);
}

export const LOW_SCORE = 50;
