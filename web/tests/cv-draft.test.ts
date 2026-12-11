import { describe, expect, it } from "vitest";

import { draftToStructured, draftToText, emptyDraft } from "@/lib/cv/draft";

const contact = { full_name: "Ece Yıldız", email: "ece@example.com", phone: null, location: "İzmir" };
const draft = {
  ...emptyDraft(),
  summary: { text: "Veri analizine meraklı öğrenci.", source_ids: ["F1"] },
  projects: [{ name: "Kampüs anketi", bullets: [{ text: "200 öğrenciden veri topladım.", source_ids: ["F2"] }] }],
  education: [{ institution: "Ege Üniversitesi", degree: "Lisans", field_of_study: "İstatistik", start_date: "2022", end_date: null }],
  skills: [{ name: "Python" }, { name: "SQL" }],
};

describe("draft conversion", () => {
  it("keeps every section in the stored structure", () => {
    const structured = draftToStructured(draft, contact);
    expect(structured.contact.full_name).toBe("Ece Yıldız");
    expect(structured.projects[0].bullets).toEqual(["200 öğrenciden veri topladım."]);
    expect(structured.skills.map((s) => s.name)).toEqual(["Python", "SQL"]);
  });

  it("writes readable text in resume order", () => {
    const text = draftToText(draft, contact);
    expect(text.split("\n")[0]).toBe("Ece Yıldız");
    expect(text).toContain("PROJELER\nKampüs anketi\n- 200 öğrenciden veri topladım.");
    expect(text.indexOf("EĞİTİM")).toBeLessThan(text.indexOf("BECERİLER"));
    expect(text).not.toContain("null");
  });
});
