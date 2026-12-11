"""Recognising that two skill names mean the same thing, by embedding."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Protocol

import numpy as np

from cvai.scoring.skills import normalize_skill


class SimilarityEncoder(Protocol):
    """Returns one unit-length vector per text."""

    def encode_similarity(self, texts: list[str]) -> np.ndarray: ...


class EmbeddingSimilarity:
    """Cosine similarity with a cache.

    Skill names repeat constantly between requests, and the same name must give
    the same vector for a score to be reproducible.
    """

    def __init__(self, encoder: SimilarityEncoder, cache_path: Path | None = None) -> None:
        self._encoder = encoder
        self._path = cache_path
        self._lock = threading.Lock()
        self._vectors: dict[str, np.ndarray] = {}
        if cache_path and cache_path.exists():
            try:
                saved = json.loads(cache_path.read_text(encoding="utf-8"))
                self._vectors = {k: np.asarray(v, dtype=np.float32) for k, v in saved.items()}
            except ValueError:
                pass  # only a cache

    def matrix(self, left: list[str], right: list[str]) -> np.ndarray:
        keys = [normalize_skill(text) for text in (*left, *right)]
        with self._lock:
            new = sorted({key for key in keys if key not in self._vectors})
            if new:
                self._vectors.update(zip(new, self._encoder.encode_similarity(new)))
                self._save()
            vectors = np.asarray([self._vectors[key] for key in keys])
        return vectors[: len(left)] @ vectors[len(left) :].T

    def _save(self) -> None:
        if self._path is None:
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        data = {k: [round(float(x), 6) for x in v] for k, v in self._vectors.items()}
        temporary = self._path.with_suffix(".tmp")
        temporary.write_text(json.dumps(data), encoding="utf-8")
        temporary.replace(self._path)
