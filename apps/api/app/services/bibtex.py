"""Lightweight BibTeX parser for importing references without external dependencies."""

from __future__ import annotations

import re
from dataclasses import dataclass

ENTRY_RE = re.compile(r"@\w+\s*\{\s*[^,]+,(.*?)\n\}", re.DOTALL)
FIELD_RE = re.compile(r"(\w+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|\"([^\"]*)\"|(\d+))", re.DOTALL)


@dataclass
class BibtexEntry:
    title: str
    authors: list[str]
    year: int | None
    venue: str | None
    doi: str | None


def parse_bibtex(content: str) -> list[BibtexEntry]:
    entries: list[BibtexEntry] = []
    # Match entries flexibly even without newline before closing brace
    chunks = re.split(r"(?=@\w+\s*\{)", content)
    for chunk in chunks:
        chunk = chunk.strip()
        if not chunk.startswith("@"):
            continue
        fields: dict[str, str] = {}
        for match in FIELD_RE.finditer(chunk):
            key = match.group(1).lower()
            val = match.group(2) or match.group(3) or match.group(4) or ""
            fields[key] = re.sub(r"\s+", " ", val.replace("{", "").replace("}", "")).strip()

        title = fields.get("title")
        if not title:
            continue
        raw_author = fields.get("author", "")
        authors = [a.strip() for a in re.split(r"\s+and\s+", raw_author) if a.strip()]
        year_raw = fields.get("year", "")
        year = int(year_raw) if year_raw.isdigit() else None
        venue = fields.get("journal") or fields.get("booktitle") or fields.get("publisher") or None
        doi = fields.get("doi") or None
        entries.append(BibtexEntry(title=title, authors=authors, year=year, venue=venue, doi=doi))
    return entries
