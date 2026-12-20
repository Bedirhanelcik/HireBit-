import { describe, expect, it } from "vitest";

import { isSiteQuestion } from "@/lib/assistant/site-question";

describe("isSiteQuestion", () => {
  it.each([
    "cv yapmak istiyorum bu site nedir nerden yaparım",
    "Bu site nasıl çalışıyor?",
    "CV'mi nereden oluşturabilirim?",
    "HireBit nedir?",
    "Siteyi nasıl kullanırım",
    "How does this site work?",
    "Where do I create my CV?",
  ])("answers %s from the site guide", (question) => {
    expect(isSiteQuestion(question)).toBe(true);
  });

  it.each([
    "ATS nedir?",
    "CV'mi nasıl güçlendiririm?",
    "Merhaba ben Ali, bir CV hazırlamak istiyorum ne yapayım",
    "Özet bölümüne ne yazmalıyım?",
    "What is an ATS?",
  ])("sends %s to the agents", (question) => {
    expect(isSiteQuestion(question)).toBe(false);
  });
});
