import { describe, expect, it } from "vitest";

import { countWords, factsFrom, reviewMessages, say, type ResumeFacts } from "@/lib/ats/chatbot-rules";
import type { StructuredResume } from "@/lib/ats/types";
import run from "./fixtures/ats-run.json";

const ideal: ResumeFacts = {
  pageCount: 1,
  wordCount: 500,
  hasEmail: true,
  hasPhone: true,
  hasEducation: true,
  hasExperienceOrProjects: true,
  hasSkills: true,
  hasNumbers: true,
};
const first = () => 0;

describe("chatbot rules", () => {
  it("praises an ideal resume and raises nothing", () => {
    const messages = reviewMessages(ideal, first);
    expect(messages.map((m) => m.mood)).toEqual(["happy", "happy", "happy"]);
  });

  it.each([
    [{ pageCount: 2 }, "İki sayfa"],
    [{ pageCount: 4 }, "Epey uzun"],
    [{ wordCount: 120 }, "kısa"],
    [{ wordCount: 1200 }, "kalabalık"],
    [{ hasNumbers: false }, "rakam"],
  ])("comments on %o", (change, phrase) => {
    const text = reviewMessages({ ...ideal, ...change }, first).map((m) => m.text).join(" ");
    expect(text).toContain(phrase);
  });

  it("names every missing section and contact detail", () => {
    const text = reviewMessages(
      { ...ideal, hasEducation: false, hasSkills: false, hasEmail: false, hasPhone: false },
      first,
    )
      .map((m) => m.text)
      .join(" ");
    expect(text).toContain("eğitim ve beceriler");
    expect(text).toContain("E-posta adresini ve telefon numaranı");
  });

  it("skips the page comment when the page count is unknown", () => {
    expect(reviewMessages({ ...ideal, pageCount: null }, first)).toHaveLength(2);
  });

  it("has several sentences for each case", () => {
    const seen = new Set([0, 0.4, 0.8].map((r) => say("done", () => r)));
    expect(seen.size).toBe(3);
  });

  it("reads the facts from a real analysis", () => {
    const analysis = run.outputs.resume_analysis;
    const facts = factsFrom(analysis.structured as unknown as StructuredResume, analysis.text, 1);
    expect(facts.hasEmail).toBe(true);
    expect(facts.hasPhone).toBe(false);
    expect(facts.hasNumbers).toBe(true);
    expect(facts.wordCount).toBe(countWords(analysis.text));
  });

  it("does not count a year as a measurable result", () => {
    const resume = {
      contact: { full_name: null, email: null, phone: null, location: null },
      summary: null,
      experience: [{ title: "x", company: "y", bullets: ["2021 - 2023 arası çalıştım"] }],
      education: [],
      projects: [],
      skills: [],
    } as StructuredResume;
    expect(factsFrom(resume, "", null).hasNumbers).toBe(false);
  });
});
