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
