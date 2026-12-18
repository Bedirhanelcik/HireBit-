/**
 * The privacy notice (KVKK aydınlatma metni) in both interface languages.
 * Kept apart from the UI strings: it is a document, not labels.
 */

import type { Locale } from "@/lib/i18n/config";

export interface PrivacyText {
  link: string;
  title: string;
  intro: string;
  sections: { heading: string; body: string[] }[];
  back: string;
}

export const PRIVACY: Record<Locale, PrivacyText> = {
  tr: {
    link: "Gizlilik ve KVKK",
    title: "Gizlilik ve KVKK",
    intro:
      "HireBit, Bedirhan Elçik'in SENG360 dersi için geliştirdiği bir öğrenci projesidir. Bu metin, siteyi kullanırken hangi verilerinin işlendiğini ve haklarını anlatır.",
    sections: [
      {
        heading: "Veri sorumlusu",
        body: ["Bedirhan Elçik. Sorularını ve taleplerini projenin GitHub sayfası üzerinden iletebilirsin."],
      },
      {
        heading: "Hangi veriler işlenir",
        body: [
          "Yüklediğin CV ve içindeki bilgiler, sohbette yazdıkların ve tarayıcına verilen anonim oturum kimliği.",
          "Kaydetmeyi seçersen ad, e-posta, telefon ve şehir. Bunun için ayrıca onay istenir.",
        ],
      },
      {
        heading: "Ne için işlenir",
        body: [
          "CV'ni analiz etmek, simülasyon ilanlarıyla eşleştirmek ve CV'ni yazmak için. Verilerin başka bir amaçla kullanılmaz, satılmaz ve paylaşılmaz.",
          "Eşleşme puanı kodla hesaplanır. Adın, yaşın, cinsiyetin ve adresin puanı etkilemez.",
        ],
      },
      {
        heading: "Yapay zekâ hizmeti",
        body: [
          "Metinler, Google Gemini API'sinin ücretsiz katmanında işlenir. Google'ın ücretsiz katman koşullarına göre gönderilen içerik Google ürünlerini geliştirmek için kullanılabilir ve insanlar tarafından incelenebilir.",
          "Bu yüzden CV'ne gerekmeyen hassas bilgileri (T.C. kimlik numarası, sağlık bilgisi, fotoğraf gibi) ekleme.",
        ],
      },
      {
        heading: "Saklama ve silme",
        body: [
          "Kaydettiğin CV'ler, başvuruların ve hatırlanan bilgiler \"CV'lerim\" sayfasında görünür; oradan silebilirsin.",
          "Sistem kayıtlarına (log) kişisel veri yazılmaz; yalnızca anonim özetler tutulur.",
        ],
      },
      {
        heading: "Hakların",
        body: [
          "KVKK'nın 11. maddesi uyarınca verilerinin işlenip işlenmediğini öğrenme, düzeltilmesini ve silinmesini isteme haklarına sahipsin.",
        ],
      },
      {
        heading: "Kullanım sınırı",
        body: ["Ücretsiz yapay zekâ kotası herkes için yetsin diye her ziyaretçinin günlük bir kullanım hakkı vardır."],
      },
    ],
    back: "Ana sayfa",
  },
  en: {
    link: "Privacy",
    title: "Privacy",
    intro:
      "HireBit is a student project built by Bedirhan Elçik for the SENG360 course. This notice explains which of your data are processed when you use the site, and your rights.",
    sections: [
      {
        heading: "Who is responsible",
        body: ["Bedirhan Elçik. You can send questions and requests through the project's GitHub page."],
      },
      {
        heading: "What is processed",
        body: [
          "The CV you upload and what it contains, what you write in the chat, and an anonymous session id given to your browser.",
          "If you choose to save them: your name, email, phone and city. You are asked separately for this.",
        ],
      },
      {
        heading: "What for",
        body: [
          "To analyse your CV, match it with the simulated job posts and write your CV. Your data are not used for anything else, sold or shared.",
          "The match score is computed in code. Your name, age, gender and address never affect it.",
        ],
      },
      {
        heading: "The AI service",
        body: [
          "Text is processed by the free tier of the Google Gemini API. Under Google's terms for the free tier, the content may be used to improve Google's products and may be read by human reviewers.",
          "So do not put sensitive details your CV does not need (such as an ID number, health information or a photo) into it.",
        ],
      },
      {
        heading: "Keeping and deleting",
        body: [
          "Saved CVs, applications and remembered details appear on the \"My CVs\" page, where you can delete them.",
          "No personal data is written to the system logs; only anonymous summaries are kept.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          "Under Article 11 of Türkiye's data protection law (KVKK) you may learn whether your data are processed and ask for them to be corrected or deleted.",
        ],
      },
      {
        heading: "Daily limit",
        body: ["So that the free AI quota lasts for everyone, each visitor has a daily allowance."],
      },
    ],
    back: "Home",
  },
};
