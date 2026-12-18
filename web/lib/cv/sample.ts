/** A fictional resume for the landing film and the template showcase. */

import type { Contact, DraftResume } from "@/lib/cv/types";

const line = (text: string) => ({ text, source_ids: [] });

export const SAMPLE_CONTACT: Contact = {
  full_name: "Deniz Kaya",
  email: "deniz.kaya@example.com",
  phone: "+90 555 010 20 30",
  location: "İzmir",
  photo: "/sample/portrait.svg",
};

export function sampleDraft(locale: "tr" | "en"): DraftResume {
  const tr = locale === "tr";
  return {
    headline: line(tr ? "Yazılım Mühendisi" : "Software Engineer"),
    summary: line(
      tr
        ? "Python ve React ile ölçeklenebilir web servisleri geliştiren, 3 yıllık deneyime sahip yazılım mühendisi. Performans, temiz kod ve ekip içi bilgi paylaşımına önem verir."
        : "Software engineer with 3 years of experience building scalable web services with Python and React. Cares about performance, clean code and sharing knowledge within the team.",
    ),
    experience: [
      {
        title: tr ? "Yazılım Mühendisi" : "Software Engineer",
        company: "Northwind Yazılım",
        start_date: "2022",
        end_date: "Halen",
        bullets: [
          line(tr ? "Sipariş servisinin yanıt süresini %43 azalttı." : "Cut the order service's response time by 43%."),
          line(tr ? "React ile müşteri panelini yeniden yazdı; 12 bin aktif kullanıcıya ulaştı." : "Rebuilt the customer dashboard in React, now used by 12k active users."),
          line(tr ? "CI/CD hattını kurup dağıtım süresini 40 dakikadan 8 dakikaya indirdi." : "Set up the CI/CD pipeline and cut deploy time from 40 to 8 minutes."),
        ],
      },
      {
        title: tr ? "Stajyer Geliştirici" : "Developer Intern",
        company: "Kordon Teknoloji",
        start_date: "2021",
        end_date: "2022",
        bullets: [
          line(tr ? "Python ile 5 iç raporu otomatikleştirdi, haftada 6 saat kazandırdı." : "Automated 5 internal reports in Python, saving 6 hours a week."),
          line(tr ? "REST API testlerini yazarak kapsama oranını %80'e çıkardı." : "Wrote REST API tests that raised coverage to 80%."),
        ],
      },
    ],
    projects: [
      {
        name: tr ? "Kampüs Etkinlik Uygulaması" : "Campus Events App",
        bullets: [line(tr ? "Next.js ve PostgreSQL ile 2.000 öğrencinin kullandığı etkinlik takvimi." : "Event calendar built with Next.js and PostgreSQL, used by 2,000 students.")],
      },
    ],
    education: [
      {
        institution: "Ege Üniversitesi",
        degree: tr ? "Lisans" : "BSc",
        field_of_study: tr ? "Bilgisayar Mühendisliği" : "Computer Engineering",
        start_date: "2018",
        end_date: "2022",
      },
    ],
    skills: ["Python", "React", "TypeScript", "PostgreSQL", "Docker", "FastAPI", "Git", "AWS"].map((name) => ({ name })),
    certifications: [line("AWS Certified Cloud Practitioner")],
    languages: [line(tr ? "Türkçe (ana dil)" : "Turkish (native)"), line(tr ? "İngilizce (C1)" : "English (C1)")],
    changes: [],
  };
}
