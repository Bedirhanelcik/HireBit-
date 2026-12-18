"""Builds the PDF fonts in public/fonts/pdf from the @fontsource packages.

Fontsource ships each script as its own file (latin, latin-ext, ...), while the
PDF renderer takes one file per weight. This merges the subsets a resume
needs (Turkish takes latin + latin-ext) into one TTF per weight. Fonts are OFL-1.1.

Run once after `npm install`: python scripts/make-pdf-fonts.py
"""

from pathlib import Path

from fontTools.merge import Merger
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "fonts" / "pdf"
# Space Mono has no Cyrillic or Greek; the Noto faces cover Russian and Greek too.
FAMILIES = {
    "noto-sans": ("NotoSans", ("latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek")),
    "noto-serif": ("NotoSerif", ("latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek")),
    "space-mono": ("SpaceMono", ("latin", "latin-ext")),
}

OUT.mkdir(parents=True, exist_ok=True)
for package, (name, subsets) in FAMILIES.items():
    files = ROOT / "node_modules" / "@fontsource" / package / "files"
    for weight in ("400", "700"):
        parts = []
        for subset in subsets:
            font = TTFont(files / f"{package}-{subset}-{weight}-normal.woff")
            font.flavor = None
            path = OUT / f"_{subset}.ttf"
            font.save(path)
            parts.append(str(path))
        merged = Merger().merge(parts)
        merged.save(OUT / f"{name}-{weight}.ttf")
        for part in parts:
            Path(part).unlink()
        print("wrote", f"{name}-{weight}.ttf")
