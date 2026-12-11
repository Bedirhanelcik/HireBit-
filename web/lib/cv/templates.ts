/**
 * Resume templates and resume languages, all without AI.
 *
 * A template only changes how the same content looks; every one stays
 * ATS-friendly (one column, real text, standard headings, no tables).
 * A resume language swaps the section headings and the "present" word;
 * translating the sentences themselves needs the AI and is a separate step.
 */

export type HeadingStyle = "rule" | "band" | "caps" | "side" | "underline" | "box" | "dots" | "plain";
export type FontFamily = "mono" | "sans" | "serif";

export interface CvTemplate {
  id: string;
  name: string;
  font: FontFamily;
  heading: HeadingStyle;
  /** Accent colour for headings and the name. Kept dark enough to print. */
  accent: string;
  align: "left" | "center";
  dense?: boolean;
}

export const TEMPLATES: CvTemplate[] = [
  { id: "klasik", name: "Klasik", font: "mono", heading: "rule", accent: "#0e0e12", align: "left" },
  { id: "mor", name: "Mor Piksel", font: "mono", heading: "band", accent: "#5b21b6", align: "left" },
  { id: "akademik", name: "Akademik", font: "serif", heading: "caps", accent: "#1f2937", align: "center" },
  { id: "modern", name: "Modern", font: "sans", heading: "side", accent: "#2563eb", align: "left" },
  { id: "minimal", name: "Minimal", font: "sans", heading: "plain", accent: "#111827", align: "left", dense: true },
  { id: "kurumsal", name: "Kurumsal", font: "serif", heading: "underline", accent: "#0f3d5e", align: "left" },
  { id: "teknik", name: "Teknik", font: "mono", heading: "box", accent: "#065f46", align: "left", dense: true },
  { id: "zarif", name: "Zarif", font: "serif", heading: "dots", accent: "#7c2d12", align: "center" },
  { id: "girisim", name: "Girişim", font: "sans", heading: "band", accent: "#be185d", align: "left" },
  { id: "mezun", name: "Yeni Mezun", font: "sans", heading: "rule", accent: "#6d28d9", align: "center" },
  { id: "yonetici", name: "Yönetici", font: "serif", heading: "side", accent: "#111827", align: "left" },
  { id: "kompakt", name: "Kompakt", font: "mono", heading: "underline", accent: "#374151", align: "left", dense: true },
];

export const DEFAULT_TEMPLATE = TEMPLATES[0];

export function templateById(id: string | null | undefined): CvTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? DEFAULT_TEMPLATE;
}

export type SectionKey = "summary" | "experience" | "projects" | "education" | "skills" | "certifications" | "languages";

interface ResumeLanguage {
  code: string;
  name: string;
  /** Right-to-left scripts flip the page direction. */
  rtl?: boolean;
  headings: Record<SectionKey, string>;
  present: string;
}

export const RESUME_LANGUAGES: ResumeLanguage[] = [
  { code: "tr", name: "Türkçe", present: "Halen", headings: { summary: "Özet", experience: "Deneyim", projects: "Projeler", education: "Eğitim", skills: "Beceriler", certifications: "Sertifikalar", languages: "Diller" } },
  { code: "en", name: "English", present: "Present", headings: { summary: "Summary", experience: "Experience", projects: "Projects", education: "Education", skills: "Skills", certifications: "Certifications", languages: "Languages" } },
  { code: "de", name: "Deutsch", present: "Heute", headings: { summary: "Profil", experience: "Berufserfahrung", projects: "Projekte", education: "Ausbildung", skills: "Kenntnisse", certifications: "Zertifikate", languages: "Sprachen" } },
  { code: "fr", name: "Français", present: "Aujourd'hui", headings: { summary: "Profil", experience: "Expérience", projects: "Projets", education: "Formation", skills: "Compétences", certifications: "Certifications", languages: "Langues" } },
  { code: "es", name: "Español", present: "Actualidad", headings: { summary: "Perfil", experience: "Experiencia", projects: "Proyectos", education: "Educación", skills: "Habilidades", certifications: "Certificaciones", languages: "Idiomas" } },
  { code: "it", name: "Italiano", present: "Oggi", headings: { summary: "Profilo", experience: "Esperienza", projects: "Progetti", education: "Istruzione", skills: "Competenze", certifications: "Certificazioni", languages: "Lingue" } },
  { code: "pt", name: "Português", present: "Atual", headings: { summary: "Resumo", experience: "Experiência", projects: "Projetos", education: "Formação", skills: "Competências", certifications: "Certificações", languages: "Idiomas" } },
  { code: "nl", name: "Nederlands", present: "Heden", headings: { summary: "Profiel", experience: "Werkervaring", projects: "Projecten", education: "Opleiding", skills: "Vaardigheden", certifications: "Certificaten", languages: "Talen" } },
  { code: "pl", name: "Polski", present: "Obecnie", headings: { summary: "Podsumowanie", experience: "Doświadczenie", projects: "Projekty", education: "Wykształcenie", skills: "Umiejętności", certifications: "Certyfikaty", languages: "Języki" } },
  { code: "sv", name: "Svenska", present: "Nu", headings: { summary: "Profil", experience: "Erfarenhet", projects: "Projekt", education: "Utbildning", skills: "Färdigheter", certifications: "Certifikat", languages: "Språk" } },
  { code: "ru", name: "Русский", present: "наст. время", headings: { summary: "О себе", experience: "Опыт работы", projects: "Проекты", education: "Образование", skills: "Навыки", certifications: "Сертификаты", languages: "Языки" } },
  { code: "ar", name: "العربية", rtl: true, present: "حتى الآن", headings: { summary: "نبذة", experience: "الخبرة", projects: "المشاريع", education: "التعليم", skills: "المهارات", certifications: "الشهادات", languages: "اللغات" } },
  { code: "ja", name: "日本語", present: "現在", headings: { summary: "概要", experience: "職歴", projects: "プロジェクト", education: "学歴", skills: "スキル", certifications: "資格", languages: "語学" } },
  { code: "zh", name: "中文", present: "至今", headings: { summary: "个人简介", experience: "工作经历", projects: "项目经历", education: "教育背景", skills: "技能", certifications: "证书", languages: "语言" } },
  { code: "ko", name: "한국어", present: "현재", headings: { summary: "요약", experience: "경력", projects: "프로젝트", education: "학력", skills: "기술", certifications: "자격증", languages: "언어" } },
];

export function resumeLanguage(code: string | null | undefined): ResumeLanguage {
  return RESUME_LANGUAGES.find((l) => l.code === code) ?? RESUME_LANGUAGES[0];
}

const PRESENT_WORDS = new Set(RESUME_LANGUAGES.map((l) => l.present.toLocaleLowerCase("tr")).concat(["halen", "devam ediyor", "günümüz", "present", "current"]));

/** A date as shown in the chosen language: only the "present" word changes. */
export function localDate(value: string | null, code: string): string | null {
  if (!value) return null;
  return PRESENT_WORDS.has(value.trim().toLocaleLowerCase("tr")) ? resumeLanguage(code).present : value;
}
