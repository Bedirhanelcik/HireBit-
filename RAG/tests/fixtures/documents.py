"""Real document fixtures.

These build genuine PDF and DOCX files in memory rather than stubbing the
extractor's input. A mocked "extraction result" would test nothing: the whole
risk in this layer is how real files behave -- two-column tables, missing text
layers, encryption, odd encodings -- and a fake input cannot exhibit any of it.

The PDF is assembled by hand with a correct cross-reference table, so pypdf
parses it exactly as it would a file from Word or LaTeX. No extra dependency is
needed for that; pypdf can read PDFs but not author text in them.
"""

from __future__ import annotations

import io


def _pdf_escape(text: str) -> str:
    """Escape a string for a PDF literal."""
    return text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


def make_pdf(pages: list[list[str]]) -> bytes:
    """Build a valid single- or multi-page PDF containing the given lines.

    `pages` is a list of pages, each a list of text lines.
    """
    objects: list[bytes] = []

    def add(body: bytes) -> int:
        objects.append(body)
        return len(objects)  # object numbers are 1-based

    font_num_placeholder = None

    # Object layout: catalog, pages, then per page a content stream and a page
    # object, then one shared font. Numbers are assigned as objects are added,
    # so the references below are computed rather than hard-coded.
    catalog_num = add(b"")      # filled in once the pages object number is known
    pages_num = add(b"")
    page_nums: list[int] = []
    content_nums: list[int] = []

    for lines in pages:
        text_ops = ["BT", "/F1 12 Tf", "14 TL", "72 720 Td"]
        for index, line in enumerate(lines):
            if index == 0:
                text_ops.append(f"({_pdf_escape(line)}) Tj")
            else:
                text_ops.append(f"T* ({_pdf_escape(line)}) Tj")
        text_ops.append("ET")
        stream = ("\n".join(text_ops)).encode("latin-1")
        content_nums.append(add(b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream"))
        page_nums.append(add(b""))  # filled in below, needs the font number

    font_num = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    objects[catalog_num - 1] = b"<< /Type /Catalog /Pages %d 0 R >>" % pages_num
    kids = b" ".join(b"%d 0 R" % n for n in page_nums)
    objects[pages_num - 1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, len(page_nums))

    for page_num, content_num in zip(page_nums, content_nums):
        objects[page_num - 1] = (
            b"<< /Type /Page /Parent %d 0 R /MediaBox [0 0 612 792] "
            b"/Contents %d 0 R /Resources << /Font << /F1 %d 0 R >> >> >>"
            % (pages_num, content_num, font_num)
        )

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")

    offsets: list[int] = []
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % number)
        out.write(body)
        out.write(b"\nendobj\n")

    xref_start = out.tell()
    out.write(b"xref\n")
    out.write(b"0 %d\n" % (len(objects) + 1))
    # Every xref entry is exactly 20 bytes, including the trailing space+newline.
    out.write(b"0000000000 65535 f \n")
    for offset in offsets:
        out.write(b"%010d 00000 n \n" % offset)

    out.write(b"trailer\n<< /Size %d /Root %d 0 R >>\n" % (len(objects) + 1, catalog_num))
    out.write(b"startxref\n%d\n%%%%EOF\n" % xref_start)

    return out.getvalue()


def make_docx(paragraphs: list[str], tables: list[list[list[str]]] | None = None) -> bytes:
    """Build a real .docx with the given paragraphs and tables.

    Tables matter: many resume templates lay the entire document out inside
    one, and an extractor that reads only paragraphs returns nothing for them.
    """
    import docx

    document = docx.Document()
    for text in paragraphs:
        document.add_paragraph(text)

    for table_rows in tables or []:
        if not table_rows:
            continue
        table = document.add_table(rows=len(table_rows), cols=len(table_rows[0]))
        for row_index, row in enumerate(table_rows):
            for col_index, value in enumerate(row):
                table.cell(row_index, col_index).text = value

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


#: A realistic resume, used where the test needs believable input rather than
#: a specific edge case. Invented person, clearly fictional.
RESUME_LINES = [
    "DENIZ KAYA",
    "deniz.kaya@example.com | +90 555 010 2030 | Istanbul, Turkiye",
    "github.com/example-deniz | linkedin.com/in/example-deniz",
    "",
    "SUMMARY",
    "Backend engineer with five years building Python services on Postgres.",
    "",
    "EXPERIENCE",
    "Senior Backend Engineer, Northwind Logistics (2022 - Present)",
    "Cut p99 order-dispatch latency by 43% by moving fan-out onto a queue.",
    "Migrated 1,200,000 shipment records to Postgres with no downtime.",
    "Reduced on-call pages by 60% after adding tracing to four services.",
    "",
    "Backend Engineer, Dataworks (2019 - 2022)",
    "Built a REST API sustaining 40k requests per minute at peak.",
    "Introduced contract tests that caught 12 breaking changes pre-release.",
    "",
    "EDUCATION",
    "BSc Computer Engineering, Example University (2015 - 2019)",
    "",
    "SKILLS",
    "Python, FastAPI, PostgreSQL, Docker, Kubernetes, Redis, Git, pytest",
]
