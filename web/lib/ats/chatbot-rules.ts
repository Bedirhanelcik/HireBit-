/**
 * The simulation chatbot's comments on a resume. Rules, not a model
 * (plan 4.3): page count, word count, required sections, measurable results,
 * contact details. Each case has several sentences and one is picked at
 * random, so the bot does not repeat itself.
 */

import type { StructuredResume } from "@/lib/ats/types";

export type Tone = "happy" | "normal" | "worried";

export interface BotMessage {
  text: string;
  mood: Tone;
}

export interface ResumeFacts {
  pageCount: number | null;
  wordCount: number;
  hasEmail: boolean;
  hasPhone: boolean;
  hasEducation: boolean;
  hasExperienceOrProjects: boolean;
  hasSkills: boolean;
  hasNumbers: boolean;
}

const NUMBER = /(\d+\s*%|%\s*\d+|yüzde\s*\d+|\d+[.,]?\d*\s*(?:kat|kişi|müşteri|kullanıcı|proje|saat|gün|ay|x|k\b|bin|milyon|tl|₺|\$|€))|\b\d{2,}\b(?!\s*[-–]\s*\d{4})/i;
const YEAR = /\b(19|20)\d{2}\b/g;

export function countWords(text: string | null | undefined): number {
  return (text ?? "").split(/\s+/).filter(Boolean).length;
}

export function factsFrom(resume: StructuredResume, text: string | null, pageCount: number | null): ResumeFacts {
  const lines = [
    ...resume.experience.flatMap((e) => e.bullets ?? []),
    ...resume.projects.flatMap((p) => p.bullets ?? []),
    resume.summary ?? "",
  ].map((line) => line.replace(YEAR, ""));
  return {
    pageCount,
    wordCount: countWords(text),
    hasEmail: Boolean(resume.contact?.email),
    hasPhone: Boolean(resume.contact?.phone),
    hasEducation: resume.education.length > 0,
    hasExperienceOrProjects: resume.experience.length > 0 || resume.projects.length > 0,
    hasSkills: resume.skills.length > 0,
    hasNumbers: lines.some((line) => NUMBER.test(line)),
  };
}

const SAY = {
  start: [
    "CV'ni inceliyorum…",
    "Bir bakayım… CV'ni okuyorum.",
    "Tamam, CV'n elimde. İnceliyorum…",
  ],
  pagesOne: [
    "Tek sayfa, tam kıvamında!",
    "Bir sayfa: işe alımcılar buna bayılır.",
    "Tek sayfaya sığdırmışsın, harika.",
  ],
  pagesTwo: [
    "İki sayfa biraz uzun. Tek sayfaya inebilir mi?",
    "Biraz uzun olmuş; iki sayfa yerine bir sayfa daha etkili olabilir.",
    "İki sayfa… Belki bazı eski ayrıntılar çıkarılabilir.",
  ],
  pagesMany: [
    "Epey uzun! Kısaltalım mı?",
    "Bu CV birkaç sayfa sürüyor. En güçlü kısımları öne çıkarıp kısaltmak iyi olur.",
    "Uzun bir CV olmuş. Okuyan kişi ilk yarım dakikada karar veriyor, kısaltalım.",
  ],
  wordsShort: [
    "Biraz kısa; kendini anlatmaya daha çok yer var.",
    "Çok kısa tutmuşsun. Projelerini ya da sonuçlarını eklemek puanı artırabilir.",
    "Kısa ve öz, ama biraz fazla kısa. Kendini daha çok anlatabilirsin.",
  ],
  wordsIdeal: [
    "Uzunluk ideal.",
    "Kelime sayısı tam yerinde.",
    "Ne çok uzun ne çok kısa, güzel.",
  ],
  wordsLong: [
    "Biraz kalabalık; bazı cümleleri kısaltabilirsin.",
    "Çok fazla metin var, önemli olanlar kaybolabilir.",
    "Metin uzun; madde işaretleriyle sadeleştirmek okunmasını kolaylaştırır.",
  ],
  missing: [
    "Bir şey eksik gibi: {missing} bölümünü göremedim.",
    "{missing} bölümü yok gibi görünüyor. Eklersen ATS seni daha iyi tanır.",
    "Hmm, {missing} kısmını bulamadım. Eklemeye ne dersin?",
  ],
  numbersYes: [
    "Sonuçlarını rakamla anlatmışsın, çok iyi!",
    "Ölçülebilir başarılar var, bu ATS'nin de işe alımcının da hoşuna gider.",
    "Rakamlar konuşuyor, harika.",
  ],
  numbersNo: [
    "İpucu: başarılarını rakamla anlat (ör. “%20 hızlandırdım”).",
    "Hiç rakam görmedim. “50 kullanıcı”, “3 proje” gibi sayılar CV'ni güçlendirir.",
    "Sonuçlarını sayıyla göstermek fark yaratır: kaç kişi, yüzde kaç, ne kadar sürede?",
  ],
  contact: [
    "{missing} göremedim. İşe alımcı sana nasıl ulaşacak?",
    "Dikkat: {missing} eksik. İletişim bilgisi olmadan başvuru yarım kalır.",
    "{missing} eklemeyi unutma, yoksa sana ulaşamazlar.",
  ],
  done: [
    "Sana en uygun ilanları buldum, görmek için tıkla!",
    "İlanlar hazır! En uygun olanları sıraladım, görmek için tıkla.",
    "Eşleştirme bitti. Gel, ilanlara bakalım!",
  ],
  listed: [
    "İlanları senin için sıraladım, en yüksek puanlılara başvurman daha mantıklı olabilir.",
    "En uygun ilanlar en üstte. Puanı yüksek olanlarla başlamak iyi bir fikir.",
    "Sıralama hazır. Yeşil halkalı ilanlar sana en yakın olanlar.",
  ],
} as const;

export type Phrase = keyof typeof SAY;

export function say(key: Phrase, random: () => number = Math.random, missing = ""): string {
  const options = SAY[key];
  return options[Math.floor(random() * options.length) % options.length].replace("{missing}", missing);
}

function joinTr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ve ${items[items.length - 1]}`;
}

/** The comments, in the order the bot says them. */
export function reviewMessages(facts: ResumeFacts, random: () => number = Math.random): BotMessage[] {
  const messages: BotMessage[] = [];

  if (facts.pageCount !== null) {
    if (facts.pageCount <= 1) messages.push({ text: say("pagesOne", random), mood: "happy" });
    else if (facts.pageCount === 2) messages.push({ text: say("pagesTwo", random), mood: "normal" });
    else messages.push({ text: say("pagesMany", random), mood: "worried" });
  }

  if (facts.wordCount < 200) messages.push({ text: say("wordsShort", random), mood: "worried" });
  else if (facts.wordCount <= 800) messages.push({ text: say("wordsIdeal", random), mood: "happy" });
  else messages.push({ text: say("wordsLong", random), mood: "normal" });

  const sections = [
    !facts.hasEducation && "eğitim",
    !facts.hasExperienceOrProjects && "deneyim ya da proje",
    !facts.hasSkills && "beceriler",
  ].filter(Boolean) as string[];
  if (sections.length) messages.push({ text: say("missing", random, joinTr(sections)), mood: "worried" });

  messages.push(
    facts.hasNumbers
      ? { text: say("numbersYes", random), mood: "happy" }
      : { text: say("numbersNo", random), mood: "normal" },
  );

  const contact = [!facts.hasEmail && "e-posta adresini", !facts.hasPhone && "telefon numaranı"].filter(
    Boolean,
  ) as string[];
  if (contact.length) {
    const text = say("contact", random, joinTr(contact));
    messages.push({ text: text.charAt(0).toUpperCase() + text.slice(1), mood: "worried" });
  }
  return messages;
}
