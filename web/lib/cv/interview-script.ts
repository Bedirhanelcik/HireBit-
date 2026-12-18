/**
 * The opening questions of the first-resume interview (plan 2.2-A). Asked by
 * the site, so the Interview agent is called only once there are answers to
 * read; its follow-up questions come after.
 */

import type { InterviewQuestion } from "@/lib/cv/types";

export const FACT_QUESTIONS: (InterviewQuestion & { placeholder: string; optional?: boolean })[] = [
  { text: "Hangi okulda okuyorsun ya da okudun?", kind: "fact", options: [], placeholder: "ör. Ege Üniversitesi" },
  { text: "Bölümün ve sınıfın ne? Mezunsan ne zaman mezun oldun?", kind: "fact", options: [], placeholder: "ör. İstatistik, 3. sınıf" },
  { text: "Nelerle ilgileniyorsun? Hangi alanda çalışmak istersin?", kind: "fact", options: [], placeholder: "ör. veri analizi, oyun geliştirme" },
  { text: "Kulüp, gönüllü iş ya da topluluk deneyimin var mı?", kind: "fact", options: [], placeholder: "ör. bilim kulübünde etkinlik düzenledim", optional: true },
  { text: "Okulda ya da kendi başına yaptığın bir proje anlat.", kind: "fact", options: [], placeholder: "ne yaptın, hangi araçları kullandın, sonuç ne oldu?", optional: true },
  { text: "Hangi araçları, programları ya da dilleri kullanabiliyorsun?", kind: "fact", options: [], placeholder: "ör. Excel, Python, İngilizce (B2)", optional: true },
];

export interface Scenario extends InterviewQuestion {
  scene: "team" | "deadline" | "conflict";
}

export const SCENARIOS: Scenario[] = [
  {
    scene: "deadline",
    kind: "scenario",
    text: "Grup projesinde bir takım arkadaşın teslim tarihini kaçırdı. Ne yaparsın?",
    options: [
      "Onunla konuşur, neye takıldığını sorar, işi birlikte bölüştürürüm.",
      "Onun kısmını sessizce kendim tamamlarım.",
      "Durumu hemen hocaya bildiririm.",
      "Yeni bir plan yapıp herkese yeniden görev dağıtırım.",
    ],
  },
  {
    scene: "team",
    kind: "scenario",
    text: "Yeni bir kulüpte kimse ilk etkinliği organize etmek istemiyor. Ne yaparsın?",
    options: [
      "Gönüllü olur, bir plan çıkarıp görev dağıtırım.",
      "Birinin başlamasını bekler, sonra yardım ederim.",
      "Fikir toplamak için kısa bir anket hazırlarım.",
      "Önce benzer kulüplerin nasıl yaptığını araştırırım.",
    ],
  },
  {
    scene: "conflict",
    kind: "scenario",
    text: "Stajda kullandığın araç bir gün tamamen değişti ve kimse eğitim vermedi. Ne yaparsın?",
    options: [
      "Dokümanları okuyup deneyerek kendim öğrenirim.",
      "Bilen bir çalışma arkadaşımdan kısa bir gösterim isterim.",
      "Eski araçla devam etmek için izin isterim.",
      "Öğrendiklerimi not edip ekip için kısa bir rehber yazarım.",
    ],
  },
];

const FACT_QUESTIONS_EN: typeof FACT_QUESTIONS = [
  { text: "Which school do you go to, or did you go to?", kind: "fact", options: [], placeholder: "e.g. Ege University" },
  { text: "What is your major and year? If you graduated, when?", kind: "fact", options: [], placeholder: "e.g. Statistics, 3rd year" },
  { text: "What are you interested in? Which field would you like to work in?", kind: "fact", options: [], placeholder: "e.g. data analysis, game development" },
  { text: "Do you have any club, volunteer or community experience?", kind: "fact", options: [], placeholder: "e.g. I organised events in the science club", optional: true },
  { text: "Tell me about a project you did at school or on your own.", kind: "fact", options: [], placeholder: "what did you do, which tools did you use, what was the result?", optional: true },
  { text: "Which tools, programs or languages can you use?", kind: "fact", options: [], placeholder: "e.g. Excel, Python, English (B2)", optional: true },
];

const SCENARIOS_EN: Scenario[] = [
  {
    scene: "deadline",
    kind: "scenario",
    text: "A teammate in your group project missed the deadline. What do you do?",
    options: [
      "I talk to them, ask what they got stuck on and we split the work together.",
      "I quietly finish their part myself.",
      "I report it to the instructor right away.",
      "I make a new plan and give everyone new tasks.",
    ],
  },
  {
    scene: "team",
    kind: "scenario",
    text: "In a new club, nobody wants to organise the first event. What do you do?",
    options: [
      "I volunteer, draw up a plan and hand out tasks.",
      "I wait for someone to start, then help.",
      "I prepare a short survey to collect ideas.",
      "I first look into how similar clubs do it.",
    ],
  },
  {
    scene: "conflict",
    kind: "scenario",
    text: "One day the tool you use at your internship changed completely and nobody gave any training. What do you do?",
    options: [
      "I read the docs and learn it myself by trying.",
      "I ask a colleague who knows it for a short demo.",
      "I ask for permission to keep using the old tool.",
      "I take notes on what I learn and write a short guide for the team.",
    ],
  },
];

/** The opening questions and scenarios in the interface language. */
export function interviewScript(locale: string) {
  return locale === "tr"
    ? { facts: FACT_QUESTIONS, scenarios: SCENARIOS }
    : { facts: FACT_QUESTIONS_EN, scenarios: SCENARIOS_EN };
}
