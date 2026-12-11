/**
 * Resolving extracted skill names onto the canonical taxonomy.
 *
 * The agent returns skills as the resume words them ("Node.js", "postgres",
 * "REST APIs"). Matching has to collapse those onto one `skills` row, because
 * the whole point of the relational taxonomy is that a resume saying "JS" and
 * a posting saying "JavaScript" meet at the same id. Without it, matching
 * degrades to substring comparison over free text — which is exactly what the
 * previous generation of this product did.
 *
 * Pure and framework-free, so the rules are unit tested directly rather than
 * inferred from a database round trip.
 */

export interface TaxonomySkill {
  id: string;
  slug: string;
  name: string;
  aliases: string[];
}

export interface ExtractedSkill {
  name: string;
  evidence?: string | null;
  level_hint?: string | null;
}

export interface ResolvedSkill {
  skillId: string;
  canonicalName: string;
  /** The surface form the resume used, kept for the UI. */
  sourceName: string;
  evidence: string | null;
}

export interface SkillResolution {
  resolved: ResolvedSkill[];
  /**
   * Names no taxonomy entry matched. Surfaced rather than dropped: these are
   * skills the resume genuinely claims, and silently losing them would make
   * the gap analysis wrong in the candidate's favour and then against them.
   */
  unresolved: string[];
}

/**
 * Fold a term to a comparable key.
 *
 * Mirrors `_normalize_term` in `intencareer_ai/scoring/ats.py`. The two must
 * agree: the Python side decides whether a skill counts as corroborated and
 * this side decides which row it is, and a disagreement would show a skill as
 * matched in one place and missing in the other.
 */
export function normalizeTerm(term: string): string {
  const folded = term
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  // Drop a trailing plural so "APIs" and "API" agree. Three-character minimum
  // so "os" and "is" are left alone.
  return folded.replace(/\b(\w{3,})s\b/g, "$1");
}

/**
 * Build a lookup from every known surface form to its skill.
 *
 * Canonical names take precedence over aliases: if one skill's alias collides
 * with another's real name, the real name wins, because that is the less
 * surprising outcome for whoever reads the result.
 */
export function buildSkillIndex(taxonomy: TaxonomySkill[]): Map<string, TaxonomySkill> {
  const index = new Map<string, TaxonomySkill>();

  for (const skill of taxonomy) {
    for (const alias of skill.aliases ?? []) {
      const key = normalizeTerm(alias);
      if (key && !index.has(key)) index.set(key, skill);
    }
  }

  // Second pass, overwriting: a canonical name is authoritative.
  for (const skill of taxonomy) {
    for (const form of [skill.name, skill.slug]) {
      const key = normalizeTerm(form);
      if (key) index.set(key, skill);
    }
  }

  return index;
}

export function resolveSkills(
  extracted: ExtractedSkill[],
  taxonomy: TaxonomySkill[],
): SkillResolution {
  const index = buildSkillIndex(taxonomy);
  const resolved: ResolvedSkill[] = [];
  const unresolved: string[] = [];
  const seenSkillIds = new Set<string>();
  const seenUnresolved = new Set<string>();

  for (const item of extracted) {
    const name = (item.name ?? "").trim();
    if (!name) continue;

    const key = normalizeTerm(name);
    const match = key ? index.get(key) : undefined;

    if (!match) {
      // De-duplicate case-insensitively so "Figma" and "figma" are one entry.
      const dedupeKey = key || name.toLowerCase();
      if (!seenUnresolved.has(dedupeKey)) {
        seenUnresolved.add(dedupeKey);
        unresolved.push(name);
      }
      continue;
    }

    if (seenSkillIds.has(match.id)) {
      // The same skill named twice ("JS" and "JavaScript"). Keep the first,
      // but upgrade its evidence if this mention has some and the first did
      // not — evidence is what the match breakdown attributes a claim to.
      const existing = resolved.find((r) => r.skillId === match.id);
      if (existing && !existing.evidence && item.evidence?.trim()) {
        existing.evidence = item.evidence.trim();
      }
      continue;
    }

    seenSkillIds.add(match.id);
    resolved.push({
      skillId: match.id,
      canonicalName: match.name,
      sourceName: name,
      evidence: item.evidence?.trim() || null,
    });
  }

  return { resolved, unresolved };
}
