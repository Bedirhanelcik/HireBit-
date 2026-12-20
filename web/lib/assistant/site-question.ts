/**
 * Questions about the site itself ("what is this site, where do I make a CV?")
 * are answered by code: the knowledge base holds CV guides, not the site's
 * own menu, and a model call would only answer "not in the documents".
 */

const PATTERNS: RegExp[] = [
  /\bbu site/,
  /\bsite(yi|nin|de|ye)?\b.*\b(ne|nedir|nasil|neye|ne ise)\b/,
  /\b(ne|nedir|nasil)\b.*\bsite/,
  /\bhirebit\b.*\b(ne|nedir|nasil)\b/,
  /\b(ne|nedir)\b.*\bhirebit\b/,
  /\bnere(den|de|ye)?\b/,
  /\bnerden\b/,
  /\bnasil kullan/,
  /\bhangi (sayfa|bolum|menu|buton)/,
  /\b(this|the) (site|website|page)\b/,
  /\bwhat is hirebit\b/,
  /\bhow (do|can) i use\b/,
  /\bwhere (do|can|should) i\b/,
];

/** Lowercase, Turkish letters folded to ASCII, punctuation turned into spaces. */
function normalise(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c] ?? c)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isSiteQuestion(question: string): boolean {
  const text = normalise(question);
  return PATTERNS.some((pattern) => pattern.test(text));
}
