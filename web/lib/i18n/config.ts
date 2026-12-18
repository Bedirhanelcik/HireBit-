/** Interface languages. English is what a first visit sees; Turkish stays the fallback for every key. */

export const LOCALES = ["tr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "cvai-lang";
export const LOCALE_NAMES: Record<Locale, string> = { tr: "Türkçe", en: "English" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}
