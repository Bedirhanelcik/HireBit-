import { describe, expect, it } from "vitest";

import {
  buildSkillIndex,
  normalizeTerm,
  resolveSkills,
  type TaxonomySkill,
} from "@/lib/resume/skills";

const TAXONOMY: TaxonomySkill[] = [
  { id: "s-js", slug: "javascript", name: "JavaScript", aliases: ["js", "ecmascript"] },
  { id: "s-ts", slug: "typescript", name: "TypeScript", aliases: ["ts"] },
  { id: "s-pg", slug: "postgresql", name: "PostgreSQL", aliases: ["postgres", "psql", "pg"] },
  { id: "s-node", slug: "nodejs", name: "Node.js", aliases: ["node", "node js"] },
  { id: "s-rest", slug: "rest-api", name: "REST APIs", aliases: ["rest", "restful", "http api"] },
  { id: "s-k8s", slug: "kubernetes", name: "Kubernetes", aliases: ["k8s", "eks"] },
];

describe("normalizeTerm", () => {
  it("folds case and punctuation", () => {
    expect(normalizeTerm("Node.js")).toBe("node js");
    expect(normalizeTerm("CI/CD")).toBe("ci cd");
    expect(normalizeTerm("  C#  ")).toBe("c");
  });

  it("drops a trailing plural so APIs and API agree", () => {
    expect(normalizeTerm("REST APIs")).toBe(normalizeTerm("REST API"));
  });

  it("leaves very short words alone", () => {
    // Stripping the "s" from "os" or "is" would create false matches.
    expect(normalizeTerm("os")).toBe("os");
  });

  it("matches the Python side's folding of the documented cases", () => {
    // These exact pairs are what `_normalize_term` in scoring/ats.py handles;
    // the two implementations must agree or a skill shows as matched in one
    // place and missing in the other.
    expect(normalizeTerm("PostgreSQL")).toBe("postgresql");
    expect(normalizeTerm("Kubernetes")).toBe("kubernete");
    expect(normalizeTerm("REST APIs")).toBe("rest api");
  });
});

describe("buildSkillIndex", () => {
  it("indexes names, slugs and aliases", () => {
    const index = buildSkillIndex(TAXONOMY);
    expect(index.get(normalizeTerm("JavaScript"))?.id).toBe("s-js");
    expect(index.get(normalizeTerm("js"))?.id).toBe("s-js");
    expect(index.get(normalizeTerm("javascript"))?.id).toBe("s-js");
  });

  it("lets a canonical name win over another skill's alias", () => {
    const colliding: TaxonomySkill[] = [
      { id: "s-a", slug: "go", name: "Go", aliases: ["golang"] },
      // "go" as an alias of something else must not shadow the real "Go".
      { id: "s-b", slug: "google-cloud", name: "Google Cloud", aliases: ["go", "gcp"] },
    ];
    const index = buildSkillIndex(colliding);
    expect(index.get("go")?.id).toBe("s-a");
  });
});

describe("resolveSkills", () => {
  it("maps surface forms onto canonical skills", () => {
    const { resolved, unresolved } = resolveSkills(
      [
        { name: "JS", evidence: "Built the frontend in JS" },
        { name: "postgres", evidence: "Ran the primary cluster" },
        { name: "k8s" },
      ],
      TAXONOMY,
    );

    expect(unresolved).toEqual([]);
    expect(resolved.map((r) => r.canonicalName)).toEqual(["JavaScript", "PostgreSQL", "Kubernetes"]);
    expect(resolved[0].sourceName).toBe("JS");
    expect(resolved[0].evidence).toBe("Built the frontend in JS");
    expect(resolved[2].evidence).toBeNull();
  });

  it("reports unknown skills instead of dropping them", () => {
    // Losing a claimed skill silently would make the gap analysis wrong.
    const { resolved, unresolved } = resolveSkills(
      [{ name: "TypeScript" }, { name: "Elixir" }, { name: "Telepathy" }],
      TAXONOMY,
    );
    expect(resolved).toHaveLength(1);
    expect(unresolved).toEqual(["Elixir", "Telepathy"]);
  });

  it("collapses two names for the same skill", () => {
    const { resolved } = resolveSkills([{ name: "JS" }, { name: "JavaScript" }], TAXONOMY);
    expect(resolved).toHaveLength(1);
  });

  it("upgrades evidence when a later mention has some and the first did not", () => {
    // Evidence is what the match breakdown attributes a claim to, so the
    // better-supported mention should win.
    const { resolved } = resolveSkills(
      [{ name: "JS" }, { name: "JavaScript", evidence: "Shipped the editor in JavaScript" }],
      TAXONOMY,
    );
    expect(resolved).toHaveLength(1);
    expect(resolved[0].evidence).toBe("Shipped the editor in JavaScript");
  });

  it("does not downgrade evidence that is already present", () => {
    const { resolved } = resolveSkills(
      [{ name: "JS", evidence: "first mention" }, { name: "JavaScript" }],
      TAXONOMY,
    );
    expect(resolved[0].evidence).toBe("first mention");
  });

  it("de-duplicates unresolved names case-insensitively", () => {
    const { unresolved } = resolveSkills([{ name: "Elixir" }, { name: "elixir" }], TAXONOMY);
    expect(unresolved).toEqual(["Elixir"]);
  });

  it("ignores blank names", () => {
    const { resolved, unresolved } = resolveSkills(
      [{ name: "   " }, { name: "" }, { name: "TypeScript" }],
      TAXONOMY,
    );
    expect(resolved).toHaveLength(1);
    expect(unresolved).toEqual([]);
  });

  it("handles an empty taxonomy without throwing", () => {
    const { resolved, unresolved } = resolveSkills([{ name: "JavaScript" }], []);
    expect(resolved).toEqual([]);
    expect(unresolved).toEqual(["JavaScript"]);
  });

  it("tolerates a taxonomy row with no aliases array", () => {
    const sparse = [{ id: "x", slug: "rust", name: "Rust" } as TaxonomySkill];
    const { resolved } = resolveSkills([{ name: "Rust" }], sparse);
    expect(resolved[0].skillId).toBe("x");
  });
});
