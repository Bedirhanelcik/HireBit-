"""Indexes `corpus/` for the Knowledge agent. Uses a little embedding quota.

    uv run --no-editable python scripts/build_corpus.py

Writes to the same store the services read (`CHROMA_PERSIST_DIR`). Anything in
the store that is not a corpus file is removed. Restart running services after
it: they keep their keyword index in memory.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cvai.knowledge.config import Settings  # noqa: E402
from cvai.knowledge.service import RAGService  # noqa: E402

CORPUS = Path(__file__).resolve().parents[1] / "corpus"


def main() -> int:
    files = sorted(p for p in CORPUS.glob("*.md") if p.name != "SOURCES.md")
    service = RAGService(Settings())
    keep = {p.name for p in files}
    for document in service.list_documents():
        if document.source_file not in keep:
            service.remove_document(document.source_file)
    result = service.ingest_files(files)
    print(f"{len(result.ingested_files)} documents, {result.chunk_count} chunks.")
    if result.failed_files:
        print(f"Failed: {', '.join(result.failed_files)}")
    return 1 if result.failed_files else 0


if __name__ == "__main__":
    raise SystemExit(main())
