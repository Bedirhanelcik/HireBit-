/**
 * The Critic's reasons arrive in English (the code checks are fixed strings,
 * the model's are free text). The site shows them in the visitor's language:
 * known reasons are translated, anything else becomes one plain sentence.
 */

type Rule = { pattern: RegExp; tr: (m: RegExpMatchArray) => string };

const RULES: Rule[] = [
  { pattern: /^No source was given\.?$/i, tr: () => "Hangi bilgine dayandığı belirtilmemiş." },
  { pattern: /^Cites a source that does not exist/i, tr: () => "Var olmayan bir bilgiye dayanıyor." },
  { pattern: /^The skill is not in the sources\.?$/i, tr: () => "Bu beceriyi sen belirtmedin." },
  { pattern: /^A skill is not in the sources: (.+?)\.?$/i, tr: (m) => `Bu beceriyi sen belirtmedin: ${m[1]}.` },
  { pattern: /^A number is not in the sources: (.+?)\.?$/i, tr: (m) => `Bu sayıyı sen vermedin: ${m[1]}.` },
  { pattern: /^The (.+) is not in the sources\.?$/i, tr: () => "Bu bilgi senin verdiklerinde yok." },
];

export function criticReason(reason: string, locale: string): string {
  if (locale !== "tr") return reason;
  for (const rule of RULES) {
    const match = reason.trim().match(rule.pattern);
    if (match) return rule.tr(match);
  }
  return "Verdiğin bilgilerle desteklenmiyor.";
}
