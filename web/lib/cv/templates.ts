/**
 * Resume templates and resume languages, all without AI.
 *
 * A template only changes how the same content looks. Templates differ in
 * layout (one column, a side column, a banner header, a timeline), type,
 * heading style and colour. Every one keeps real, selectable text and
 * standard section headings, so an ATS can still read it. A resume language
 * swaps the section headings and the "present" word; translating the
 * sentences themselves needs the AI and is a separate step.
 */

export type HeadingStyle = "rule" | "band" | "caps" | "side" | "underline" | "box" | "dots" | "plain";
export type FontFamily = "mono" | "sans" | "serif";
/** How the header sits: plain lines, a full-width colour banner, name and contact split, or a thick top bar. */
export type HeaderStyle = "plain" | "banner" | "split" | "topbar";
/** One column, a side column on the left or right, or one column with a timeline. */
export type BodyLayout = "single" | "sidebarLeft" | "sidebarRight" | "timeline";

export interface CvTemplate {
  id: string;
  name: { tr: string; en: string };
  font: FontFamily;
  heading: HeadingStyle;
  header: HeaderStyle;
  body: BodyLayout;
  /** Accent colour for headings and the name. Kept dark enough to print. */
  accent: string;
  align: "left" | "center";
  /** Side column: a light tint of the accent, or filled with it (white text). */
  side?: "tint" | "filled";
  dense?: boolean;
  /** Skills as small boxed tags rather than a dotted line. */
  chips?: boolean;
  /** Education before experience: for students and new graduates. */
  educationFirst?: boolean;
}

export const TEMPLATES: CvTemplate[] = [
  { id: "klasik", name: { tr: "Klasik", en: "Classic" }, font: "serif", heading: "rule", header: "plain", body: "single", accent: "#111111", align: "left" },
  { id: "modern", name: { tr: "Modern", en: "Modern" }, font: "sans", heading: "side", header: "plain", body: "sidebarLeft", side: "tint", accent: "#2563eb", align: "left", chips: true },
  { id: "kurumsal", name: { tr: "Kurumsal", en: "Corporate" }, font: "serif", heading: "underline", header: "banner", body: "single", accent: "#0f3d5e", align: "left" },
  { id: "zaman", name: { tr: "Zaman Çizelgesi", en: "Timeline" }, font: "sans", heading: "caps", header: "split", body: "timeline", accent: "#0f766e", align: "left" },
  { id: "mor", name: { tr: "Mor Piksel", en: "Purple Pixel" }, font: "mono", heading: "band", header: "banner", body: "single", accent: "#5b21b6", align: "left", chips: true },
  { id: "akademik", name: { tr: "Akademik", en: "Academic" }, font: "serif", heading: "caps", header: "plain", body: "single", accent: "#1f2937", align: "center", educationFirst: true },
  { id: "minimal", name: { tr: "Minimal", en: "Minimal" }, font: "sans", heading: "plain", header: "split", body: "single", accent: "#111827", align: "left", dense: true },
  { id: "teknik", name: { tr: "Teknik", en: "Technical" }, font: "mono", heading: "box", header: "plain", body: "sidebarRight", side: "tint", accent: "#065f46", align: "left", dense: true, chips: true },
  { id: "zarif", name: { tr: "Zarif", en: "Elegant" }, font: "serif", heading: "dots", header: "plain", body: "single", accent: "#7c2d12", align: "center" },
  { id: "girisim", name: { tr: "Girişim", en: "Startup" }, font: "sans", heading: "band", header: "plain", body: "sidebarLeft", side: "filled", accent: "#be185d", align: "left" },
  { id: "mezun", name: { tr: "Yeni Mezun", en: "Graduate" }, font: "sans", heading: "rule", header: "topbar", body: "single", accent: "#6d28d9", align: "center", educationFirst: true, chips: true },
  { id: "yonetici", name: { tr: "Yönetici", en: "Executive" }, font: "serif", heading: "side", header: "topbar", body: "single", accent: "#111827", align: "left" },
  { id: "kompakt", name: { tr: "Kompakt", en: "Compact" }, font: "mono", heading: "underline", header: "split", body: "sidebarRight", side: "tint", accent: "#374151", align: "left", dense: true },
  { id: "yaratici", name: { tr: "Yaratıcı", en: "Creative" }, font: "sans", heading: "box", header: "plain", body: "sidebarLeft", side: "filled", accent: "#c2410c", align: "left", chips: true },
  { id: "iskandinav", name: { tr: "İskandinav", en: "Nordic" }, font: "sans", heading: "rule", header: "split", body: "timeline", accent: "#475569", align: "left", dense: true },
  { id: "arastirmaci", name: { tr: "Araştırmacı", en: "Researcher" }, font: "serif", heading: "underline", header: "banner", body: "timeline", accent: "#1e3a8a", align: "left", educationFirst: true },
];

export const DEFAULT_TEMPLATE = TEMPLATES[0];

export function templateById(id: string | null | undefined): CvTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? DEFAULT_TEMPLATE;
}

/** The template's name in the interface language. */
export function templateName(template: CvTemplate, locale: string): string {
  return locale === "tr" ? template.name.tr : template.name.en;
}

export type SectionKey = "contact" | "summary" | "experience" | "projects" | "education" | "skills" | "certifications" | "languages";

interface ResumeLanguage {
  code: string;
  name: string;
  /** Right-to-left scripts flip the page direction. */
  rtl?: boolean;
  headings: Record<SectionKey, string>;
  present: string;
}

export const RESUME_LANGUAGES: ResumeLanguage[] = [
  { code: "tr", name: "Türkçe", present: "Halen", headings: { contact: "İletişim", summary: "Özet", experience: "Deneyim", projects: "Projeler", education: "Eğitim", skills: "Beceriler", certifications: "Sertifikalar", languages: "Diller" } },
  { code: "en", name: "English", present: "Present", headings: { contact: "Contact", summary: "Summary", experience: "Experience", projects: "Projects", education: "Education", skills: "Skills", certifications: "Certifications", languages: "Languages" } },
  { code: "de", name: "Deutsch", present: "Heute", headings: { contact: "Kontakt", summary: "Profil", experience: "Berufserfahrung", projects: "Projekte", education: "Ausbildung", skills: "Kenntnisse", certifications: "Zertifikate", languages: "Sprachen" } },
  { code: "fr", name: "Français", present: "Aujourd'hui", headings: { contact: "Contact", summary: "Profil", experience: "Expérience", projects: "Projets", education: "Formation", skills: "Compétences", certifications: "Certifications", languages: "Langues" } },
  { code: "es", name: "Español", present: "Actualidad", headings: { contact: "Contacto", summary: "Perfil", experience: "Experiencia", projects: "Proyectos", education: "Educación", skills: "Habilidades", certifications: "Certificaciones", languages: "Idiomas" } },
  { code: "it", name: "Italiano", present: "Oggi", headings: { contact: "Contatti", summary: "Profilo", experience: "Esperienza", projects: "Progetti", education: "Istruzione", skills: "Competenze", certifications: "Certificazioni", languages: "Lingue" } },
  { code: "pt", name: "Português", present: "Atual", headings: { contact: "Contacto", summary: "Resumo", experience: "Experiência", projects: "Projetos", education: "Formação", skills: "Competências", certifications: "Certificações", languages: "Idiomas" } },
  { code: "nl", name: "Nederlands", present: "Heden", headings: { contact: "Contact", summary: "Profiel", experience: "Werkervaring", projects: "Projecten", education: "Opleiding", skills: "Vaardigheden", certifications: "Certificaten", languages: "Talen" } },
  { code: "pl", name: "Polski", present: "Obecnie", headings: { contact: "Kontakt", summary: "Podsumowanie", experience: "Doświadczenie", projects: "Projekty", education: "Wykształcenie", skills: "Umiejętności", certifications: "Certyfikaty", languages: "Języki" } },
  { code: "sv", name: "Svenska", present: "Nu", headings: { contact: "Kontakt", summary: "Profil", experience: "Erfarenhet", projects: "Projekt", education: "Utbildning", skills: "Färdigheter", certifications: "Certifikat", languages: "Språk" } },
  { code: "ru", name: "Русский", present: "наст. время", headings: { contact: "Контакты", summary: "О себе", experience: "Опыт работы", projects: "Проекты", education: "Образование", skills: "Навыки", certifications: "Сертификаты", languages: "Языки" } },
  { code: "ar", name: "العربية", rtl: true, present: "حتى الآن", headings: { contact: "التواصل", summary: "نبذة", experience: "الخبرة", projects: "المشاريع", education: "التعليم", skills: "المهارات", certifications: "الشهادات", languages: "اللغات" } },
  { code: "ja", name: "日本語", present: "現在", headings: { contact: "連絡先", summary: "概要", experience: "職歴", projects: "プロジェクト", education: "学歴", skills: "スキル", certifications: "資格", languages: "語学" } },
  { code: "zh", name: "中文", present: "至今", headings: { contact: "联系方式", summary: "个人简介", experience: "工作经历", projects: "项目经历", education: "教育背景", skills: "技能", certifications: "证书", languages: "语言" } },
  { code: "ko", name: "한국어", present: "현재", headings: { contact: "연락처", summary: "요약", experience: "경력", projects: "프로젝트", education: "학력", skills: "기술", certifications: "자격증", languages: "언어" } },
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
