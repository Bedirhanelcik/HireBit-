"""Server-side document extraction.

Runs here, never in the browser. The previous generation of this product
extracted PDF and DOCX text with client-side libraries and inserted the result
straight into the database, which meant the stored resume text was whatever the
client chose to send: unvalidated, unbounded, and trivially forgeable.

PDF handling reuses `cvai.knowledge.ingestion.loaders`, which is already covered by the
retrieval project's test suite (including page numbering). DOCX is added here
because resumes need it and the retrieval corpus never did -- `cvai.knowledge` is left
untouched so its 467 tests keep meaning what they meant.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from pathlib import Path

from cvai.knowledge.ingestion.loaders import PageContent

#: Formats a resume may arrive in. Anything else is refused by name rather than
#: attempted and failed, so the user gets a sentence instead of a stack trace.
SUPPORTED_SUFFIXES = {".pdf", ".docx", ".txt", ".md"}

#: Matches the `resumes` storage bucket's own limit (0008_storage.sql). Keeping
#: the two in agreement means a file that uploaded successfully cannot then be
#: rejected here.
MAX_BYTES = 10 * 1024 * 1024

#: A resume longer than this is a portfolio, a thesis, or a mis-upload. The cap
#: also bounds what reaches the model: an unbounded document would silently
#: blow the context window and cost a wasted call.
MAX_PAGES = 15

#: Below this, there is nothing to analyse. The usual cause is a scanned or
#: image-only PDF with no text layer, which is worth saying explicitly because
#: the fix (export a text PDF) is not obvious.
MIN_CHARS = 200


class ExtractionError(Exception):
    """Extraction failed for a reason the user can act on.

    Carries a stable `code` so the HTTP layer and the UI can map it to copy
    without string-matching a message.
    """

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class ExtractedDocument:
    text: str
    page_count: int
    word_count: int
    #: Per-page text, so a citation can name the page a claim came from.
    pages: list[PageContent] = field(default_factory=list)

    def as_dict(self) -> dict[str, object]:
        return {
            "text": self.text,
            "page_count": self.page_count,
            "word_count": self.word_count,
        }


def _normalize_whitespace(text: str) -> str:
    """Tidy extracted text without destroying its line structure.

    Line breaks matter: they are how bullet lists and section headings survive
    into the parsing step. So runs of spaces collapse, runs of blank lines
    collapse to one, and single newlines are preserved.
    """
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # Tabs are PRESERVED. DOCX table rows are joined with a tab to keep a
    # two-column layout from merging a heading into the value beside it, and
    # folding tabs into spaces here would throw that boundary away again --
    # which it silently did until a test caught it.
    text = re.sub(r"[  ]+", " ", text)
    text = re.sub(r"\t+", "\t", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ \t]*\n[ \t]*", "\n", text)
    return text.strip()


def _extract_pdf(data: bytes) -> list[PageContent]:
    import pypdf

    try:
        reader = pypdf.PdfReader(io.BytesIO(data))
    except Exception as exc:
        raise ExtractionError(
            "unreadable_pdf",
            "That PDF could not be opened. It may be corrupted or not a PDF at all.",
        ) from exc

    # An encrypted PDF reports zero usable text rather than failing outright, so
    # it has to be checked explicitly or the user is told their resume is empty.
    if getattr(reader, "is_encrypted", False):
        try:
            # An owner-password-only PDF often opens with an empty user password.
            if reader.decrypt("") == 0:
                raise ExtractionError(
                    "encrypted_pdf",
                    "That PDF is password protected. Remove the protection and upload it again.",
                )
        except ExtractionError:
            raise
        except Exception as exc:
            raise ExtractionError(
                "encrypted_pdf",
                "That PDF is password protected. Remove the protection and upload it again.",
            ) from exc

    if len(reader.pages) > MAX_PAGES:
        raise ExtractionError(
            "too_many_pages",
            f"That document has {len(reader.pages)} pages. Resumes are limited to {MAX_PAGES}.",
        )

    pages: list[PageContent] = []
    for index, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
        except Exception:
            # One unreadable page must not lose the rest of the document.
            text = ""
        if text.strip():
            pages.append(PageContent(text=_normalize_whitespace(text), page_number=index))

    return pages


def _extract_docx(data: bytes) -> list[PageContent]:
    """Extract paragraphs and table cells from a .docx.

    Tables are included deliberately: a large share of resume templates lay the
    whole document out in an invisible table, and reading only paragraphs
    returns almost nothing for those files.

    DOCX has no fixed pagination -- page breaks are computed by the renderer --
    so `page_number` is None rather than a guess.
    """
    import zipfile

    import docx
    from docx.opc.exceptions import PackageNotFoundError

    # A .docx is a zip; a legacy .doc is an OLE2 compound file. People rename
    # the extension and are then told their resume is unreadable, which is true
    # but useless. Detecting the signature lets the message name the fix.
    if data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" or data[:4] == b"\xd0\xcf\x11\xe0":
        raise ExtractionError(
            "legacy_doc_format",
            "That looks like an older .doc file rather than a .docx. "
            "Open it in Word and use Save As to produce a .docx, then upload that.",
        )

    try:
        document = docx.Document(io.BytesIO(data))
    except (PackageNotFoundError, zipfile.BadZipFile) as exc:
        # Not a zip container at all, so not a .docx whatever the extension says.
        raise ExtractionError(
            "unreadable_docx",
            "That file could not be opened as a Word document. "
            "If it is an older .doc file, save it as .docx and try again.",
        ) from exc
    except Exception as exc:
        raise ExtractionError(
            "unreadable_docx", "That Word document could not be read."
        ) from exc

    blocks: list[str] = [p.text for p in document.paragraphs if p.text and p.text.strip()]

    for table in document.tables:
        for row in table.rows:
            # Join cells with a tab so a two-column layout does not merge a
            # heading into the line beside it.
            cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
            # Merged cells repeat their text across the span; de-duplicate
            # consecutively so a merged header is not emitted several times.
            deduped: list[str] = []
            for cell in cells:
                if not deduped or deduped[-1] != cell:
                    deduped.append(cell)
            if deduped:
                blocks.append("\t".join(deduped))

    text = _normalize_whitespace("\n".join(blocks))
    return [PageContent(text=text, page_number=None)] if text else []


def _extract_plain(data: bytes) -> list[PageContent]:
    for encoding in ("utf-8", "utf-8-sig", "cp1254", "latin-1"):
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover - latin-1 decodes any byte sequence
        raise ExtractionError("unreadable_text", "That text file's encoding could not be determined.")

    text = _normalize_whitespace(text)
    return [PageContent(text=text, page_number=None)] if text else []


def extract_document(data: bytes, filename: str) -> ExtractedDocument:
    """Turn uploaded bytes into text, or raise a reason the user can act on."""
    if not data:
        raise ExtractionError("empty_file", "That file is empty.")

    if len(data) > MAX_BYTES:
        raise ExtractionError(
            "file_too_large",
            f"That file is {len(data) / 1_048_576:.1f} MB. The limit is {MAX_BYTES // 1_048_576} MB.",
        )

    suffix = Path(filename or "").suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        raise ExtractionError(
            "unsupported_file_type",
            f"{suffix or 'That file type'} is not supported. Upload a PDF or a DOCX.",
        )

    if suffix == ".pdf":
        pages = _extract_pdf(data)
    elif suffix == ".docx":
        pages = _extract_docx(data)
    else:
        pages = _extract_plain(data)

    text = _normalize_whitespace("\n\n".join(p.text for p in pages))

    if len(text) < MIN_CHARS:
        raise ExtractionError(
            "no_text_layer",
            "Almost no text could be read from that file. If it is a scanned or "
            "image-based PDF, export a text version and upload that instead.",
        )

    return ExtractedDocument(
        text=text,
        # A DOCX has no page count we can know; report what we have rather than
        # inventing one.
        page_count=len([p for p in pages if p.page_number is not None]) or 1,
        word_count=len(text.split()),
        pages=pages,
    )
