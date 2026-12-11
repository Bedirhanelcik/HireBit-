"""Document extraction, against real PDF and DOCX files.

Nothing here is mocked. Every test builds an actual file and runs the real
extractor over it, because the failures that matter in this layer only exist in
real files: table-based layouts, missing text layers, encryption, encodings.
"""

from __future__ import annotations

import pytest

from intencareer_ai.resume.extraction import (
    MAX_BYTES,
    MAX_PAGES,
    ExtractionError,
    extract_document,
)
from tests.fixtures.documents import RESUME_LINES, make_docx, make_pdf


class TestPdf:
    def test_reads_text_from_a_real_pdf(self) -> None:
        data = make_pdf([RESUME_LINES])
        result = extract_document(data, "resume.pdf")

        assert "DENIZ KAYA" in result.text
        assert "deniz.kaya@example.com" in result.text
        assert "PostgreSQL" in result.text
        assert result.page_count == 1
        assert result.word_count > 50

    def test_the_fixture_really_is_a_pdf(self) -> None:
        # Guards the fixture itself: if make_pdf ever produced something pypdf
        # merely tolerated, every PDF test above would be worthless.
        import pypdf
        import io

        data = make_pdf([["Hello"], ["Second page"]])
        reader = pypdf.PdfReader(io.BytesIO(data))
        assert len(reader.pages) == 2

    def test_counts_pages_and_keeps_them_separate(self) -> None:
        filler = "Delivered measurable improvements across several services."
        data = make_pdf(
            [
                ["Page one content here", filler, filler],
                ["Page two content here", filler, filler],
                ["Page three content here", filler, filler],
            ]
        )
        result = extract_document(data, "multi.pdf")

        assert result.page_count == 3
        assert [p.page_number for p in result.pages] == [1, 2, 3]
        assert "Page one" in result.pages[0].text
        assert "Page two" in result.pages[1].text

    def test_rejects_a_document_longer_than_the_page_limit(self) -> None:
        data = make_pdf([[f"Page {i} with enough words to count"] for i in range(MAX_PAGES + 1)])
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(data, "long.pdf")
        assert excinfo.value.code == "too_many_pages"

    def test_rejects_a_pdf_with_no_text_layer(self) -> None:
        # A scanned resume. The advice ("export a text version") is not obvious,
        # so the error says it rather than reporting an empty document.
        data = make_pdf([[]])
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(data, "scanned.pdf")
        assert excinfo.value.code == "no_text_layer"
        assert "scanned" in excinfo.value.message.lower()

    def test_rejects_bytes_that_are_not_a_pdf(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"this is plainly not a pdf" * 20, "fake.pdf")
        assert excinfo.value.code == "unreadable_pdf"


class TestDocx:
    def test_reads_paragraphs_from_a_real_docx(self) -> None:
        data = make_docx(RESUME_LINES)
        result = extract_document(data, "resume.docx")

        assert "DENIZ KAYA" in result.text
        assert "Northwind Logistics" in result.text
        assert result.word_count > 50

    def test_reads_text_laid_out_in_a_table(self) -> None:
        # The case that breaks paragraph-only extractors: a large share of
        # resume templates put the whole document in an invisible table, and
        # reading only paragraphs returns almost nothing.
        data = make_docx(
            paragraphs=["DENIZ KAYA"],
            tables=[
                [
                    ["EXPERIENCE", "Senior Backend Engineer at Northwind, 2022 to present"],
                    ["", "Cut dispatch latency by 43% by moving fan-out onto a queue"],
                    ["SKILLS", "Python, PostgreSQL, Docker, Kubernetes, Redis, FastAPI"],
                    ["EDUCATION", "BSc Computer Engineering, Example University, 2019"],
                ]
            ],
        )
        result = extract_document(data, "table-layout.docx")

        assert "Senior Backend Engineer" in result.text
        assert "PostgreSQL" in result.text
        assert "EXPERIENCE" in result.text

    def test_does_not_repeat_merged_cell_text(self) -> None:
        # python-docx reports a merged cell once per spanned column; emitting it
        # each time would inflate the word count and the keyword density.
        data = make_docx(
            paragraphs=RESUME_LINES,
            tables=[[["Spanned heading", "Spanned heading", "Spanned heading"]]],
        )
        result = extract_document(data, "merged.docx")
        assert result.text.count("Spanned heading") == 1

    def test_separates_columns_so_they_do_not_run_together(self) -> None:
        data = make_docx(paragraphs=RESUME_LINES, tables=[[["SKILLS", "Python"]]])
        result = extract_document(data, "cols.docx")
        # Tab-separated, so a heading never merges into the value beside it.
        assert "SKILLS\tPython" in result.text

    def test_names_the_fix_for_a_legacy_doc_renamed_to_docx(self) -> None:
        # OLE2 signature: a genuine .doc with the extension changed. A .docx is
        # a zip, so this fails to open -- but "unreadable" is true and useless.
        # Detecting the signature lets the message name the actual fix.
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(
                b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"ole2 content" * 40,
                "old.docx",
            )
        assert excinfo.value.code == "legacy_doc_format"
        assert "Save As" in excinfo.value.message

    def test_rejects_a_non_zip_file_claiming_to_be_docx(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"plain text pretending to be a word document " * 20, "fake.docx")
        assert excinfo.value.code == "unreadable_docx"


class TestPlainText:
    def test_reads_utf8(self) -> None:
        text = "\n".join(RESUME_LINES)
        result = extract_document(text.encode("utf-8"), "resume.txt")
        assert "DENIZ KAYA" in result.text

    def test_reads_turkish_text_in_a_legacy_encoding(self) -> None:
        # cp1254 is what Windows Turkish locales still emit, and a resume full
        # of mojibake scores badly for reasons the candidate cannot see.
        text = "Yazılım Mühendisi\nİstanbul, Türkiye\n" + "\n".join(RESUME_LINES)
        result = extract_document(text.encode("cp1254"), "resume.txt")
        assert "Yazılım Mühendisi" in result.text
        assert "İstanbul" in result.text


class TestValidation:
    def test_rejects_an_empty_file(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"", "resume.pdf")
        assert excinfo.value.code == "empty_file"

    def test_rejects_an_oversized_file(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"x" * (MAX_BYTES + 1), "resume.pdf")
        assert excinfo.value.code == "file_too_large"

    def test_rejects_an_unsupported_extension(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"x" * 1000, "resume.pages")
        assert excinfo.value.code == "unsupported_file_type"

    def test_rejects_a_file_with_no_extension(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"x" * 1000, "resume")
        assert excinfo.value.code == "unsupported_file_type"

    def test_extension_check_is_case_insensitive(self) -> None:
        result = extract_document(make_pdf([RESUME_LINES]), "RESUME.PDF")
        assert "DENIZ KAYA" in result.text

    def test_rejects_a_document_too_short_to_analyse(self) -> None:
        with pytest.raises(ExtractionError) as excinfo:
            extract_document(b"Just a name", "resume.txt")
        assert excinfo.value.code == "no_text_layer"


class TestNormalisation:
    def test_collapses_runs_of_spaces_but_keeps_line_structure(self) -> None:
        # Line breaks are how bullet lists and section headings survive into
        # parsing, so they must not be flattened away.
        raw = "SKILLS\n\n\n\nPython     and      Postgres\nDocker\n" + "filler words " * 30
        result = extract_document(raw.encode("utf-8"), "r.txt")

        assert "Python and Postgres" in result.text
        assert "SKILLS\n\nPython" in result.text
        assert "\n\n\n" not in result.text

    def test_normalises_windows_line_endings(self) -> None:
        raw = "SKILLS\r\nPython\r\nPostgres\r\n" + "filler words " * 30
        result = extract_document(raw.encode("utf-8"), "r.txt")
        assert "\r" not in result.text
