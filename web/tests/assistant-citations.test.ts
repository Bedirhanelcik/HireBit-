import { describe, expect, it } from "vitest";

import { stripCitations } from "@/lib/assistant/citations";

describe("stripCitations", () => {
  it("removes a single chunk tag and the space before it", () => {
    expect(stripCitations("ATS bir takip sistemidir [ats-nedir.md::0].")).toBe(
      "ATS bir takip sistemidir.",
    );
  });

  it("removes repeated and grouped tags", () => {
    expect(
      stripCitations("Kısa tut [cv-temelleri.md::0][cv-temelleri.md::0]. Dürüst ol [a.md::1, b.md::2]."),
    ).toBe("Kısa tut. Dürüst ol.");
  });

  it("keeps ordinary brackets and line breaks", () => {
    expect(stripCitations("Örnek: [Ad Soyad]\n• Python")).toBe("Örnek: [Ad Soyad]\n• Python");
  });
});
