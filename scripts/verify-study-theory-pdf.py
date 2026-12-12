"""Verify the stored exam references against a supplied Italian A/B PDF. Requires pypdf."""
import argparse
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

from pypdf import PdfReader


def normalize(text):
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", text).replace("’", "'").casefold()).rstrip(".")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    args = parser.parse_args()
    private = Path(__file__).resolve().parents[1] / "api"
    catalog = json.loads((private / "_all-study-theory.json").read_text(encoding="utf-8"))
    rows = json.loads((private / "_video-gallery-allbooks.json").read_text(encoding="utf-8"))
    by_id = {row["id"]: row for row in rows}
    by_page = defaultdict(list)
    for examples in catalog["examples"].values():
        for ref in examples:
            by_page[ref["page"]].append(ref)

    reader = PdfReader(args.pdf)
    errors = 0
    for page, refs in by_page.items():
        text = reader.pages[page - 1].extract_text() if 1 <= page <= len(reader.pages) else ""
        for ref in refs:
            num = ref["officialId"]
            pattern = rf"(?<!\d){num}(?!\d)\s+(.*?)\s*(VERO|FALSO)\b"
            record = re.search(pattern, text or "", re.S)
            row = by_id.get(ref["id"])
            if not (record and row and row["correct"] is True and record[2] == "VERO"
                    and normalize(record[1]) == normalize(row["question"])):
                errors += 1
                print(f"Da verificare: quesito {num}, pagina PDF {page}, voce {ref['id']}")
    print(f"{sum(map(len, by_page.values()))} riferimenti confrontati, {errors} da verificare.")
    return bool(errors)


if __name__ == "__main__":
    raise SystemExit(main())
