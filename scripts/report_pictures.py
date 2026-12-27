#!/usr/bin/env python3
"""Pictures of the pages shown on each deal report's own page ("inside" in content/library.json), read from the PDF.

    python3 -m pip install pymupdf pillow      # once
    python3 scripts/report_pictures.py         # draws the pictures that are missing
    python3 scripts/report_pictures.py lipton  # draws all of that report again (after a new version of the PDF)

They go to assets/pages/<id>-<page>.webp (800 px wide) and <id>-<page>@2x.webp (1600 px).
It also looks for every figure of "figures" on the page it cites, and says which ones are not there.
"""
import json
import re
import sys
from pathlib import Path

import fitz
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "pages"


def main():
    again = set(sys.argv[1:])
    OUT.mkdir(parents=True, exist_ok=True)
    for r in json.loads((ROOT / "content" / "library.json").read_text())["reports"]:
        pdf = fitz.open(ROOT / r["file"])
        if len(pdf) != r["pages"]:
            print(f"LOOK {r['id']}: the PDF has {len(pdf)} pages, content/library.json says {r['pages']}")
        paid = r.get("paid")
        for number, _, page in r.get("figures", []) + ([[f'{paid["x"]:g}', "", paid["page"]]] if paid else []):
            text = re.sub(r"\s", "", pdf[page - 1].get_text()).replace(",", ".")
            if re.sub(r"[^\d.]", "", number) not in text:
                print(f"LOOK {r['id']}: {number} is not written on page {page}")
        for page, _ in r.get("inside", []):
            small, large = OUT / f"{r['id']}-{page}.webp", OUT / f"{r['id']}-{page}@2x.webp"
            if small.exists() and large.exists() and r["id"] not in again:
                continue
            p = pdf[page - 1]
            z = 2400 / p.rect.width   # drawn large and then reduced: small letters stay clean
            x = p.get_pixmap(matrix=fitz.Matrix(z, z), alpha=False)
            im = Image.frombytes("RGB", (x.width, x.height), x.samples)
            for path, w in ((small, 800), (large, 1600)):
                im.resize((w, round(w * 9 / 16)), Image.LANCZOS).save(path, quality=80, method=6)
            print(large.relative_to(ROOT), large.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
