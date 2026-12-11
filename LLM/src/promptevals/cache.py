from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class CachedResponse:
    output_text: str
    input_tokens: int
    output_tokens: int


def cache_key(provider_type: str, model: str, params: dict[str, Any], rendered_input: str) -> str:
    payload = json.dumps(
        {
            "provider_type": provider_type,
            "model": model,
            "params": params,
            "input": rendered_input,
        },
        sort_keys=True,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class DiskCache:
    def __init__(self, directory: Path):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        return self.directory / f"{key}.json"

    def get(self, key: str) -> CachedResponse | None:
        path = self._path(key)
        if not path.exists():
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        return CachedResponse(**data)

    def set(self, key: str, response: CachedResponse) -> None:
        path = self._path(key)
        path.write_text(
            json.dumps(
                {
                    "output_text": response.output_text,
                    "input_tokens": response.input_tokens,
                    "output_tokens": response.output_tokens,
                }
            ),
            encoding="utf-8",
        )
