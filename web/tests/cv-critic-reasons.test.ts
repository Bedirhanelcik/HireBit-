import { describe, expect, it } from "vitest";

import { criticReason } from "@/lib/cv/critic-reasons";
import { structuredToDraft } from "@/lib/cv/draft";

describe("criticReason", () => {
  it("translates the code checks into Turkish", () => {
    expect(criticReason("A number is not in the sources: 43%.", "tr")).toBe("Bu sayıyı sen vermedin: 43%.");
    expect(criticReason("A skill is not in the sources: Docker.", "tr")).toBe("Bu beceriyi sen belirtmedin: Docker.");
    expect(criticReason("The company is not in the sources.", "tr")).toBe("Bu bilgi senin verdiklerinde yok.");
  });

  it("turns any other reason into one plain Turkish sentence", () => {
    expect(criticReason("'Helped with' was turned into 'led'.", "tr")).toBe("Verdiğin bilgilerle desteklenmiyor.");
  });

  it("leaves English as it is", () => {
    expect(criticReason("No source was given.", "en")).toBe("No source was given.");
  });
});

describe("structuredToDraft", () => {
  it("draws a stored resume again", () => {
    const page = structuredToDraft({
      contact: { full_name: "Deniz Kaya", email: "d@example.com" },
      summary: "Engineer.",
      experience: [{ title: "Dev", company: "Acme", start_date: "2022", end_date: null, bullets: ["Built it."] }],
      projects: [{ name: "App", description: "A web app.", bullets: [] }],
      skills: [{ name: "Python" }],
      languages: ["English (C1)"],
    });
    expect(page?.contact.full_name).toBe("Deniz Kaya");
    expect(page?.draft.experience[0].bullets[0].text).toBe("Built it.");
    expect(page?.draft.projects[0].bullets[0].text).toBe("A web app.");
    expect(page?.draft.skills.map((s) => s.name)).toEqual(["Python"]);
  });

  it("returns null for nothing", () => {
    expect(structuredToDraft(null)).toBeNull();
  });
});
