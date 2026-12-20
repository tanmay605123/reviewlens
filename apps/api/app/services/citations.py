"""Citation formatting (APA, IEEE, MLA, Harvard, Chicago) with zero hallucinated metadata."""

from __future__ import annotations

from app.models import Paper


def _first_author_surname(authors: list[str]) -> str:
    if not authors:
        return "Unknown"
    return authors[0].strip().split()[-1]


def format_inline_citation(paper: Paper, style: str, index: int = 1) -> str:
    year = str(paper.year) if paper.year else "n.d."
    surname = _first_author_surname(paper.authors or [])
    extra = " et al." if len(paper.authors or []) > 2 else ""
    if len(paper.authors or []) == 2:
        surname = f"{surname} & {_first_author_surname([paper.authors[1]])}"

    if style == "IEEE":
        return f"[{index}]"
    if style == "MLA":
        return f"({surname}{extra})"
    if style == "Harvard":
        return f"({surname}{extra}, {year})"
    if style == "Chicago":
        return f"({surname}{extra} {year})"
    # APA default
    return f"({surname}{extra}, {year})"


def format_reference_entry(paper: Paper, style: str, index: int = 1) -> str:
    authors = ", ".join(paper.authors) if paper.authors else "Unknown Author"
    year = str(paper.year) if paper.year else "n.d."
    title = paper.title.rstrip(".")
    venue = paper.venue or "Unpublished / Venue not reported"
    doi_part = f" https://doi.org/{paper.doi}" if paper.doi else ""

    if style == "IEEE":
        return f'[{index}] {authors}, "{title}," {venue}, {year}.{doi_part}'
    if style == "MLA":
        return f'{authors}. "{title}." {venue}, {year}.{doi_part}'
    if style == "Harvard":
        return f"{authors} ({year}) '{title}', {venue}.{doi_part}"
    if style == "Chicago":
        return f'{authors}. {year}. "{title}." {venue}.{doi_part}'
    # APA default
    return f"{authors} ({year}). {title}. {venue}.{doi_part}"


def build_reference_list(papers: list[Paper], style: str) -> list[dict[str, object]]:
    """Build deterministic formatted reference list matching exact citation order."""
    return [
        {
            "paperId": p.id,
            "index": idx,
            "inline": format_inline_citation(p, style, idx),
            "formatted": format_reference_entry(p, style, idx),
            "doi": p.doi,
            "verified": p.verified_reference,
        }
        for idx, p in enumerate(papers, start=1)
    ]
