"""Comparing skill names.

Three steps, cheapest first: the same word, a known synonym, then embedding
similarity. The first two are exact and free; the third only runs for what is
left and can be missing entirely without changing how the rest behaves.
"""

from __future__ import annotations

import re
from typing import Protocol

import numpy as np

#: Where two skill names count as related. `gemini-embedding-001` places
#: unrelated skills surprisingly close together: in a check of ten unrelated
#: pairs the highest were Java/JavaScript at 0.894 and Python/Java at 0.868,
#: while most true pairs across Turkish and English sat between 0.92 and 0.96.
#: Set above the first group on purpose: telling someone they have a skill they
#: lack is the worse mistake. To be calibrated on labelled pairs.
SIMILARITY_THRESHOLD = 0.91

#: Names for the same thing. The first entry is the canonical form.
_SYNONYMS: tuple[tuple[str, ...], ...] = (
    ("postgresql", "postgres", "psql"),
    ("javascript", "js", "ecmascript"),
    ("typescript", "ts"),
    ("node.js", "nodejs", "node js", "node"),
    ("react", "reactjs", "react.js"),
    ("vue", "vuejs", "vue.js"),
    ("next.js", "nextjs"),
    ("kubernetes", "k8s"),
    ("docker", "containerization", "konteynerlestirme"),
    ("ci/cd", "ci cd", "cicd", "continuous integration", "surekli entegrasyon"),
    ("rest api", "restful api", "rest", "restful", "restful web services", "rest servisleri"),
    ("c#", "csharp", "c sharp"),
    ("c++", "cpp"),
    ("golang", "go"),
    (".net", "dotnet", ".net core", "asp.net"),
    ("aws", "amazon web services"),
    ("gcp", "google cloud", "google cloud platform"),
    ("azure", "microsoft azure"),
    ("machine learning", "ml", "makine ogrenmesi", "makine ogrenimi"),
    ("deep learning", "derin ogrenme"),
    ("artificial intelligence", "ai", "yapay zeka"),
    ("natural language processing", "nlp", "dogal dil isleme"),
    ("data analysis", "data analytics", "veri analizi"),
    ("data visualization", "veri gorsellestirme"),
    ("statistics", "istatistik"),
    ("excel", "microsoft excel", "ms excel"),
    ("power bi", "powerbi", "microsoft power bi"),
    ("project management", "proje yonetimi"),
    ("product management", "urun yonetimi"),
    ("teamwork", "team work", "takim calismasi", "ekip calismasi"),
    ("communication", "communication skills", "iletisim", "iletisim becerileri"),
    ("leadership", "liderlik"),
    ("problem solving", "problem cozme"),
    ("customer relationship management", "crm", "musteri iliskileri yonetimi"),
    ("digital marketing", "dijital pazarlama"),
    ("search engine optimization", "seo"),
    ("social media management", "sosyal medya yonetimi"),
    ("accounting", "muhasebe"),
    ("sales", "satis"),
    ("english", "ingilizce"),
    ("german", "almanca"),
)

_FOLD = str.maketrans("çğıöşüâîû", "cgiosuaiu")

#: Too short or too ordinary to look for in prose: "go to market" is not Go,
#: and "R&D" is not R. These count only when listed as a skill.
_AMBIGUOUS = {"go", "r", "c", "ai", "ml", "ts", "js", "rest", "node", "sale", "react", "excel"}


def _singular(word: str) -> str:
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "js")):
        return word[:-1]
    return word


def normalize_skill(name: str) -> str:
    """One comparable spelling. Keeps `+`, `#`, `.` and `/` so that C, C++ and
    C# stay three different languages."""
    # "İ".lower() is an i plus a combining dot; map it before lowering.
    text = name.replace("İ", "i").lower().translate(_FOLD)
    text = re.sub(r"[^a-z0-9+#./ ]+", " ", text)
    words = (word.rstrip(".").strip("/") for word in text.split())
    return " ".join(_singular(word) for word in words if word)


_CANONICAL: dict[str, str] = {
    normalize_skill(name): normalize_skill(group[0]) for group in _SYNONYMS for name in group
}
_SPELLINGS: dict[str, set[str]] = {}
for _name, _main in _CANONICAL.items():
    _SPELLINGS.setdefault(_main, set()).add(_name)


def canonical_skill(name: str) -> str:
    normalized = normalize_skill(name)
    return _CANONICAL.get(normalized, normalized)


def spellings(name: str) -> set[str]:
    """Every normalised way this skill may be written."""
    main = canonical_skill(name)
    return _SPELLINGS.get(main, set()) | {main}


def count_mentions(name: str, normalized_text: str) -> int:
    """Whole-word occurrences of a skill, under any spelling."""
    terms = {t for t in spellings(name) if t and t not in _AMBIGUOUS}
    if not terms:
        return 0
    pattern = "|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True))
    return len(re.findall(rf"(?<![a-z0-9+#])(?:{pattern})(?![a-z0-9+#])", normalized_text))


def _whole_word(term: str, text: str, flags: int = 0) -> bool:
    return bool(re.search(rf"(?<![\w+#]){re.escape(term)}(?![\w+#])", text, flags))


def mentions_skill(name: str, text: str) -> bool:
    """Does free text name this skill?

    An ordinary word that is also a skill counts only when written as the skill
    is ("React", not "react to changes").
    """
    return count_mentions(name, normalize_skill(text)) > 0 or _whole_word(name.strip(), text)


def states_skill(name: str, text: str) -> bool:
    """Is this skill supported by the text, under any spelling?

    More lenient than `mentions_skill` on purpose: that one looks for claims,
    this one for evidence.
    """
    normalized = normalize_skill(text)
    return any(_whole_word(term, normalized) for term in spellings(name) if term)


def skill_names() -> list[str]:
    """The display name of every skill in the synonym list."""
    return [group[0] for group in _SYNONYMS]


def known_skills_in(text: str) -> set[str]:
    """Canonical names of every catalogued skill a text mentions."""
    normalized = normalize_skill(text)
    return {main for main in _SPELLINGS if count_mentions(main, normalized)}


class Similarity(Protocol):
    """Cosine similarity between two lists of short texts."""

    def matrix(self, left: list[str], right: list[str]) -> np.ndarray: ...
