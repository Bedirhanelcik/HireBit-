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
  progress1: ["Bölümlerini ayırıyorum: eğitim, deneyim, beceriler…", "CV'ni bölümlere ayırıyorum…"],
  progress2: ["Becerilerini açık ilanlarla karşılaştırıyorum…", "Şimdi ilanlarla eşleştiriyorum…"],
  progress3: ["Her ilan için puanı hesaplıyorum. Az kaldı!", "Puanlar hesaplanıyor, neredeyse bitti…"],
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

const SAY_EN: Record<Phrase, readonly string[]> = {
  start: ["Reading your CV…", "Let me take a look… reading your CV.", "OK, I have your CV. Looking at it now…"],
  progress1: ["Splitting it into sections: education, experience, skills…", "Breaking your CV into sections…"],
  progress2: ["Comparing your skills with the open posts…", "Now matching you with the posts…"],
  progress3: ["Calculating the score for each post. Almost there!", "Scoring the posts, nearly done…"],
  pagesOne: ["One page, just right!", "One page: recruiters love that.", "You fit it on one page, great."],
  pagesTwo: [
    "Two pages is a bit long. Could it fit on one?",
    "A little long; one page instead of two could work better.",
    "Two pages… maybe some older details can go.",
  ],
  pagesMany: [
    "That's quite long! Shall we shorten it?",
    "This CV runs over several pages. Bring the strongest parts forward and cut the rest.",
    "It's a long CV. Readers decide in the first half minute, so let's shorten it.",
  ],
  wordsShort: [
    "A bit short; there's room to say more about yourself.",
    "You kept it very short. Adding projects or results could raise your score.",
    "Short and sweet, but a little too short. You can tell more.",
  ],
  wordsIdeal: ["The length is ideal.", "The word count is just right.", "Not too long, not too short. Nice."],
  wordsLong: [
    "A bit crowded; you could shorten some sentences.",
    "There's a lot of text; the important parts may get lost.",
    "It's long; bullet points would make it easier to read.",
  ],
  missing: [
    "Something seems missing: I couldn't see a {missing} section.",
    "There seems to be no {missing} section. Add one and the ATS will know you better.",
    "Hmm, I couldn't find your {missing}. How about adding it?",
  ],
  numbersYes: [
    "You described your results with numbers, very good!",
    "Measurable results: both the ATS and the recruiter like that.",
    "The numbers speak for you, great.",
  ],
  numbersNo: [
    "Tip: describe your achievements with numbers (e.g. “made it 20% faster”).",
    "I saw no numbers. Figures like “50 users” or “3 projects” make a CV stronger.",
    "Showing results in numbers makes a difference: how many people, what percentage, how fast?",
  ],
  contact: [
    "I couldn't see {missing}. How will a recruiter reach you?",
    "Careful: {missing} is missing. Without contact details the application is incomplete.",
    "Don't forget to add {missing}, or they can't reach you.",
  ],
  done: [
    "I found the posts that fit you best, click to see them!",
    "The posts are ready! I ranked the best fits, click to see.",
    "Matching is done. Come on, let's look at the posts!",
  ],
  listed: [
    "I ranked the posts for you; applying to the highest scores first makes sense.",
    "The best fits are at the top. Starting with the high scores is a good idea.",
    "The ranking is ready. Posts with a green ring are the closest to you.",
  ],
};

export function say(key: Phrase, random: () => number = Math.random, missing = "", locale = "tr"): string {
  const options = locale === "tr" ? SAY[key] : SAY_EN[key];
  return options[Math.floor(random() * options.length) % options.length].replace("{missing}", missing);
}

function joinList(items: string[], locale: string): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${locale === "tr" ? "ve" : "and"} ${items[items.length - 1]}`;
}

/** The comments, in the order the bot says them. */
export function reviewMessages(facts: ResumeFacts, random: () => number = Math.random, locale = "tr"): BotMessage[] {
  const tr = locale === "tr";
  const messages: BotMessage[] = [];

  if (facts.pageCount !== null) {
    if (facts.pageCount <= 1) messages.push({ text: say("pagesOne", random, "", locale), mood: "happy" });
    else if (facts.pageCount === 2) messages.push({ text: say("pagesTwo", random, "", locale), mood: "normal" });
    else messages.push({ text: say("pagesMany", random, "", locale), mood: "worried" });
  }

  if (facts.wordCount < 200) messages.push({ text: say("wordsShort", random, "", locale), mood: "worried" });
  else if (facts.wordCount <= 800) messages.push({ text: say("wordsIdeal", random, "", locale), mood: "happy" });
  else messages.push({ text: say("wordsLong", random, "", locale), mood: "normal" });

  const sections = [
    !facts.hasEducation && (tr ? "eğitim" : "education"),
    !facts.hasExperienceOrProjects && (tr ? "deneyim ya da proje" : "experience or projects"),
    !facts.hasSkills && (tr ? "beceriler" : "skills"),
  ].filter(Boolean) as string[];
  if (sections.length) messages.push({ text: say("missing", random, joinList(sections, locale), locale), mood: "worried" });

  messages.push(
    facts.hasNumbers
      ? { text: say("numbersYes", random, "", locale), mood: "happy" }
      : { text: say("numbersNo", random, "", locale), mood: "normal" },
  );

  const contact = [
    !facts.hasEmail && (tr ? "e-posta adresini" : "your email address"),
    !facts.hasPhone && (tr ? "telefon numaranı" : "your phone number"),
  ].filter(Boolean) as string[];
  if (contact.length) {
    const text = say("contact", random, joinList(contact, locale), locale);
    messages.push({ text: text.charAt(0).toUpperCase() + text.slice(1), mood: "worried" });
  }
  return messages;
}
