"""ESCO: the EU's public taxonomy of skills, used to give names one identity.

`https://ec.europa.eu/esco/api` needs no key and costs nothing. It has no
Turkish (a request for it is answered in English), so a Turkish name is first
translated through the synonym list in `scoring/skills.py`.

Search results are ranked by text overlap and the first hit is often wrong:
"React" finds "react calmly in stressful situations". A hit therefore counts
only when the name equals one of its official labels.

Only skill names are sent. Answers, including "not found", are kept on disk.
"""

from __future__ import annotations

import json
import logging
import re
import threading
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from cvai.scoring.skills import canonical_skill, normalize_skill

logger = logging.getLogger(__name__)

SEARCH_URL = "https://ec.europa.eu/esco/api/search"
TIMEOUT_SECONDS = 8.0
MAX_NAME_CHARS = 80
_HITS = 5


class EscoSkill(BaseModel):
    uri: str
    label: str
    description: str | None = None


def _fetch(text: str) -> dict[str, Any]:
    query = urllib.parse.urlencode(
        {"text": text, "type": "skill", "language": "en", "limit": _HITS, "full": "true"}
    )
    with urllib.request.urlopen(f"{SEARCH_URL}?{query}", timeout=TIMEOUT_SECONDS) as response:
        return json.load(response)


def _labels(hit: dict[str, Any]) -> set[str]:
    names = [hit.get("title", ""), (hit.get("preferredLabel") or {}).get("en", "")]
    names += (hit.get("alternativeLabel") or {}).get("en", [])
    # "Python (computer programming)" is the label of Python.
    return {normalize_skill(re.sub(r"\([^)]*\)", "", name)) for name in names if name}


class EscoClient:
    def __init__(
        self,
        cache_path: Path | None = None,
        *,
        fetch: Callable[[str], dict[str, Any]] = _fetch,
    ) -> None:
        self._path = cache_path
        self._fetch = fetch
        self._lock = threading.Lock()
        self._known: dict[str, EscoSkill | None] = {}
        if cache_path and cache_path.exists():
            try:
                saved = json.loads(cache_path.read_text(encoding="utf-8"))
                self._known = {k: EscoSkill(**v) if v else None for k, v in saved.items()}
            except (ValueError, TypeError):
                logger.warning("The ESCO cache was unreadable and is being rebuilt.")

    def lookup(self, name: str) -> EscoSkill | None:
        """The ESCO skill with this name, or None if ESCO has none.

        Raises OSError when ESCO cannot be reached: that is not "no such skill".
        """
        return self.lookup_many([name])[name]

    def lookup_many(self, names: Iterable[str]) -> dict[str, EscoSkill | None]:
        keys = {name: canonical_skill(name)[:MAX_NAME_CHARS] for name in names}
        unknown = sorted({k for k in keys.values() if k and k not in self._known})
        if unknown:
            # The first alone: if ESCO is down, find out once and not per name.
            found = {unknown[0]: self._search(unknown[0])}
            with ThreadPoolExecutor(max_workers=8) as pool:
                found.update(zip(unknown[1:], pool.map(self._search, unknown[1:])))
            with self._lock:
                self._known.update(found)
                self._save()
        return {name: self._known.get(key) for name, key in keys.items()}

    def _search(self, key: str) -> EscoSkill | None:
        hits = (self._fetch(key).get("_embedded") or {}).get("results") or []
        for hit in hits:
            if key in _labels(hit):
                description = ((hit.get("description") or {}).get("en") or {}).get("literal")
                return EscoSkill(uri=hit["uri"], label=hit["title"], description=description)
        return None

    def _save(self) -> None:
        if self._path is None:
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        data = {k: v.model_dump() if v else None for k, v in sorted(self._known.items())}
        temporary = self._path.with_suffix(".tmp")
        temporary.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        temporary.replace(self._path)
