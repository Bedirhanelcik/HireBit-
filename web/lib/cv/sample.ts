/** A fictional resume for the landing film and the template showcase. */

import type { Contact, DraftResume } from "@/lib/cv/types";

const line = (text: string) => ({ text, source_ids: [] });

export const SAMPLE_CONTACT: Contact = {
  full_name: "Deniz Kaya",
  email: "deniz.kaya@example.com",
  phone: null,
  location: "İzmir",
};

export function sampleDraft(locale: "tr" | "en"): DraftResume {
  const tr = locale === "tr";
  return {
    headline: line(tr ? "Yazılım Mühendisi" : "Software Engineer"),
    summary: line(
      tr
        ? "Python ve React ile ölçeklenebilir web servisleri geliştiren yazılım mühendisi."
        : "Software engineer building scalable web services with Python and React.",
    ),
    experience: [
      {
        title: tr ? "Yazılım Mühendisi" : "Software Engineer",
        company: "Northwind Yazılım",
        start_date: "2022",
        end_date: "Halen",
        bullets: [
          line(tr ? "Sipariş servisinin yanıt süresini %43 azalttı." : "Cut order service response time by 43%."),
          line(tr ? "React ile müşteri panelini yeniden yazdı." : "Rebuilt the customer dashboard in React."),
        ],
      },
    ],
    projects: [],
    education: [
      {
        institution: "Ege Üniversitesi",
        degree: tr ? "Lisans" : "BSc",
        field_of_study: tr ? "Bilgisayar Mühendisliği" : "Computer Engineering",
        start_date: "2018",
        end_date: "2022",
      },
    ],
    skills: [{ name: "Python" }, { name: "React" }, { name: "PostgreSQL" }, { name: "Docker" }],
    certifications: [],
    languages: [line(tr ? "İngilizce (C1)" : "English (C1)")],
    changes: [],
  };
}
