"""Writing quality of a draft: the part of a resume the Writer controls.

The ATS and match scores barely move when a resume is rewritten honestly: the
Writer may not add a skill or an experience, so the facts that those scores
count stay the same. This score measures what the Writer can change: whether
it brought the candidate's relevant skills forward, kept every number, wrote
instead of pasting, and gave the resume a headline and a real summary.

Computed by code, like the other scores, so it can serve as the reward for
the Writer's learning (episodes, prompt gate) without a model judging a model.
Every check that failed carries a lesson: a sentence the Writer reads in later
runs on similar postings.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from cvai.contracts.writing import DraftResume, Fact
from cvai.scoring.skills import mentions_skill, states_skill

#: Each check follows one of the career guides the Knowledge Agent cites
#: (`corpus/`): skills_surfaced ilana-gore-uyarlama.md and ats-anahtar-kelime.md;
#: numbers_kept olculebilir-basari.md; rewritten and bullet_length
#: deneyim-maddeleri.md and star-yontemi.md; summary, headline and voice
#: ozet-bolumu.md. The weights are a judgement, like the ATS score's.

#: Bump when a check or a weight changes; stored with every result.
WRITING_VERSION = "writing-v1"

WEIGHTS: dict[str, int] = {
    "skills_surfaced": 25,
    "numbers_kept": 15,
    "rewritten": 15,
    "summary": 15,
    "headline": 10,
    "voice": 10,
    "bullet_length": 10,
}

#: What the Writer is told in later runs when a check failed.
LESSONS: dict[str, str] = {
    "skills_surfaced": "Bring the posting skills the candidate really has into the headline, the summary "
    "and the bullets where they were used; a skills list alone is not enough.",
    "numbers_kept": "Keep every number, percentage and amount from the facts; they are the strongest evidence.",
    "rewritten": "Rewrite each bullet as an achievement with an action verb; do not copy the facts word for word.",
    "summary": "Write a summary of two to four sentences (about 25-90 words) that names the target role.",
    "headline": "Give the resume a short professional headline (a role and a focus, at most 12 words).",
    "voice": "Write without first person (no I/my, ben/benim, -dım/-dim endings).",
    "bullet_length": "Keep bullets between 5 and 35 words: one achievement each.",
}

_FIRST_PERSON = re.compile(
    r"\b(i|i'm|i've|my|me|mine|ben|benim|bana|beni|bende)\b", re.IGNORECASE
)
#: Turkish first-person past tense ("geliştirdim", "yaptım"), minus common nouns.
_TR_FIRST_PERSON_VERB = re.compile(r"\b\w{3,}(?:dım|dim|dum|düm|tım|tim|tum|tüm)\b", re.IGNORECASE)
_NOT_VERBS = {
    "yardım", "eğitim", "egitim", "yönetim", "yonetim", "iletişim", "iletisim", "üretim", "uretim",
    "öğretim", "ogretim", "işletim", "isletim", "tutum", "kazanım", "kazanim", "yatırım", "yatirim",
    "bölüm", "bolum", "ekim", "hekim", "hakim", "durum", "kurum", "sistem", "tasarım", "tasarim",
}
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")


@dataclass(frozen=True)
class Check:
    name: str
    weight: int
    #: 0..1, or None when the check does not apply to this resume.
    value: float | None
    detail: str

    @property
    def passed(self) -> bool:
        return self.value is None or self.value >= 0.999


@dataclass(frozen=True)
class WritingScore:
    score: int
    checks: tuple[Check, ...]
    version: str = WRITING_VERSION

    @property
    def missed(self) -> list[str]:
        return [c.name for c in self.checks if not c.passed]

    def as_dict(self) -> dict[str, object]:
        return {
            "score": self.score,
            "version": self.version,
            "missed": self.missed,
            "checks": [
                {"name": c.name, "weight": c.weight, "value": c.value, "detail": c.detail} for c in self.checks
            ],
        }


def _words(text: str) -> int:
    return len(text.split())


def _norm(text: str) -> str:
    return re.sub(r"[^\w%]+", " ", text.lower()).strip()


def _bullets(draft: DraftResume) -> list[str]:
    lines = [b.text for e in draft.experience for b in e.bullets]
    lines += [b.text for p in draft.projects for b in p.bullets]
    return [line for line in lines if line.strip()]


def _first_person(text: str) -> bool:
    if _FIRST_PERSON.search(text):
        return True
    return any(m.group(0).lower() not in _NOT_VERBS for m in _TR_FIRST_PERSON_VERB.finditer(text))


def score_writing(
    draft: DraftResume, facts: list[Fact], job_skills: list[str] | None = None
) -> WritingScore:
    """Seven checks, weighted; a check that does not apply is left out of the total."""
    source = "\n".join(f.text for f in facts)
    bullets = _bullets(draft)
    summary = draft.summary.text if draft.summary else ""
    headline = draft.headline.text if draft.headline else ""
    prose = [headline, summary, *bullets]
    checks: list[Check] = []

    # Posting skills the candidate has, said where a recruiter reads first.
    have = [s for s in (job_skills or []) if states_skill(s, source)]
    if have:
        shown = [s for s in have if any(mentions_skill(s, line) for line in prose if line)]
        checks.append(Check("skills_surfaced", WEIGHTS["skills_surfaced"], len(shown) / len(have),
                            f"{len(shown)} of {len(have)} relevant skills in headline, summary or bullets"))
    else:
        checks.append(Check("skills_surfaced", WEIGHTS["skills_surfaced"], None, "no posting skill to surface"))

    numbers = set(_NUMBER.findall(source))
    written = " ".join(
        [*prose, *(e.start_date or "" for e in draft.experience), *(e.end_date or "" for e in draft.experience),
         *(e.start_date or "" for e in draft.education), *(e.end_date or "" for e in draft.education),
         *(line.text for line in draft.languages), *(line.text for line in draft.certifications)]
    )
    if numbers:
        kept = {n for n in numbers if n in set(_NUMBER.findall(written))}
        checks.append(Check("numbers_kept", WEIGHTS["numbers_kept"], len(kept) / len(numbers),
                            f"{len(kept)} of {len(numbers)} numbers kept"))
    else:
        checks.append(Check("numbers_kept", WEIGHTS["numbers_kept"], None, "no numbers in the facts"))

    if bullets:
        fact_texts = {_norm(f.text) for f in facts}
        fresh = [b for b in bullets if _norm(b) not in fact_texts]
        checks.append(Check("rewritten", WEIGHTS["rewritten"], len(fresh) / len(bullets),
                            f"{len(fresh)} of {len(bullets)} bullets rewritten"))
        fitting = [b for b in bullets if 5 <= _words(b) <= 35]
        checks.append(Check("bullet_length", WEIGHTS["bullet_length"], len(fitting) / len(bullets),
                            f"{len(fitting)} of {len(bullets)} bullets 5-35 words"))
    else:
        checks.append(Check("rewritten", WEIGHTS["rewritten"], None, "no bullets"))
        checks.append(Check("bullet_length", WEIGHTS["bullet_length"], None, "no bullets"))

    n = _words(summary)
    checks.append(Check("summary", WEIGHTS["summary"], 1.0 if 25 <= n <= 90 else (0.5 if n else 0.0),
                        f"{n} words"))
    checks.append(Check("headline", WEIGHTS["headline"], 1.0 if headline and _words(headline) <= 12 else 0.0,
                        headline or "missing"))
    personal = [line for line in [summary, *bullets] if line and _first_person(line)]
    checks.append(Check("voice", WEIGHTS["voice"], 0.0 if personal else 1.0,
                        f"{len(personal)} line(s) in first person"))

    applicable = [c for c in checks if c.value is not None]
    total = sum(c.weight for c in applicable)
    score = round(100 * sum(c.weight * (c.value or 0.0) for c in applicable) / total) if total else 0
    return WritingScore(score=score, checks=tuple(checks))


def lessons(missed: list[str]) -> list[str]:
    """The lesson for each check, in weight order, once each."""
    seen = [name for name in WEIGHTS if name in set(missed)]
    return [LESSONS[name] for name in seen]
