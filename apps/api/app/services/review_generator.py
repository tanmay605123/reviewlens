"""Evidence-linked literature review generator enforcing the 'no source, no sentence' rule."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Paper, Passage, Review, ReviewSection, ReviewSentence
from app.services.citations import format_inline_citation
from app.services.embeddings import ensure_passage_embeddings, retrieve_top_passages

OUTLINE_TEMPLATES: dict[str, list[str]] = {
    "assignment": [
        "1. Introduction & Scope",
        "2. Thematic Comparison of Methods",
        "3. Datasets & Evaluation Results",
        "4. Limitations & Research Gaps",
        "5. Conclusion",
    ],
    "thesis": [
        "1. Background & Problem Framing",
        "2. Methodological Taxonomy",
        "3. Datasets, Benchmarks & Experimental Setup",
        "4. Comparative Results & Statistical Rigor",
        "5. Contradictions, Limitations & Future Gaps",
    ],
    "journal": [
        "1. Related Work Overview",
        "2. Comparative Methodology & Findings",
        "3. Open Limitations & Positioning",
    ],
    "survey": [
        "1. Scope & Taxonomy",
        "2. Model Architectures & Training Paradigms",
        "3. Datasets & Evaluation Protocols",
        "4. Synthesis of Evidence & Trade-offs",
        "5. Open Challenges & Future Directions",
    ],
    "prisma": [
        "1. Review Protocol & Study Characteristics",
        "2. Quality & Reproducibility Assessment",
        "3. Synthesis of Primary Findings",
        "4. Limitations, Bias & Evidence Gaps",
    ],
}

SECTION_QUERIES: dict[str, str] = {
    "introduction": "problem objective solar forecasting overview",
    "background": "problem objective overview context",
    "related": "method baseline comparison prior work",
    "scope": "overview architecture dataset evaluation",
    "protocol": "dataset stations records evaluation setup",
    "method": "architecture model transformer lstm cnn gru attention physics",
    "taxonomy": "architecture model transformer lstm cnn gru attention",
    "dataset": "dataset data stations rooftop microgrid records proprietary public",
    "benchmark": "dataset horizon resolution split public private",
    "result": "rmse mae performance outperform baseline error significant p <",
    "synthesis": "rmse mae outperform baseline significant trade-off",
    "quality": "code available dataset statistical significance baseline test",
    "limitation": "limitation not provided proprietary nda fewer than monsoon cloud",
    "gap": "limitation missing not provided unavailable monsoon low-data",
    "contradiction": "rmse mae monsoon horizon outperform error",
    "conclusion": "outperform significant rmse mae dataset limitation",
}


@dataclass
class VerifiedSentenceCandidate:
    text: str
    passage_ids: list[str]
    verified: bool


def verify_and_filter_sentences(
    candidates: list[dict[str, Any]],
    valid_passage_ids: set[str],
) -> tuple[list[VerifiedSentenceCandidate], int]:
    """HARD RULE: Reject any sentence without at least one valid, existing passage ID."""
    kept: list[VerifiedSentenceCandidate] = []
    dropped = 0

    for item in candidates:
        text = str(item.get("text") or "").strip()
        raw_pids = item.get("passage_ids") or []
        if not isinstance(raw_pids, list) or not text:
            dropped += 1
            continue
        valid_pids: list[str] = []
        seen: set[str] = set()
        for pid in raw_pids:
            clean = str(pid).strip()
            if clean in valid_passage_ids and clean not in seen:
                valid_pids.append(clean)
                seen.add(clean)
        if not valid_pids:
            # No source -> sentence is NOT generated!
            dropped += 1
            continue
        kept.append(VerifiedSentenceCandidate(text=text, passage_ids=valid_pids, verified=True))

    return kept, dropped


def _query_for_heading(heading: str) -> str:
    lower = heading.lower()
    for key, q in SECTION_QUERIES.items():
        if key in lower:
            return q
    return heading


def _sentence_for_passage(
    paper: Paper,
    passage: Passage,
    citation_style: str,
    paper_index: int,
    explain_mode: str,
) -> str:
    cite = format_inline_citation(paper, citation_style, paper_index)
    excerpt = re.sub(r"\s+", " ", passage.text).strip()
    if excerpt.endswith("."):
        excerpt = excerpt[:-1]

    body = excerpt[0].lower() + excerpt[1:] if len(excerpt) > 1 else excerpt
    if explain_mode == "simple":
        return f"In {paper.title}, the authors report that {body} {cite}."
    if explain_mode == "expert":
        return (
            f"Empirical evidence from {paper.title} ({passage.section}, p. {passage.page}) "
            f"establishes that {body} {cite}."
        )
    return f"According to {paper.title}, {body} {cite}."


def _try_claude_section(
    heading: str,
    retrieved: list[tuple[Passage, float]],
    paper_map: dict[str, Paper],
    paper_index_map: dict[str, int],
    citation_style: str,
    explain_mode: str,
) -> list[dict[str, Any]] | None:
    settings = get_settings()
    if not settings.anthropic_api_key or not retrieved:
        return None

    context_lines = []
    for psg, _score in retrieved:
        paper = paper_map.get(psg.paper_id)
        if not paper:
            continue
        idx = paper_index_map.get(paper.id, 1)
        cite = format_inline_citation(paper, citation_style, idx)
        context_lines.append(
            f"[{psg.id}] {cite} ({paper.title}, {psg.section}, p.{psg.page}): {psg.text}"
        )

    prompt = (
        f"Write 3 to 4 literature review sentences for the section: '{heading}'.\n"
        f"Tone / Explain level: {explain_mode}. Citation style: {citation_style}.\n"
        "RULES:\n"
        "1. Use ONLY facts present in the passages below. "
        "Never invent numbers, datasets, or citations.\n"
        '2. Return ONLY a JSON array: [{"text": "...", "passage_ids": ["ID1"]}].\n'
        "3. Every single sentence MUST include at least one exact passage ID from the list.\n\n"
        "Passages:\n" + "\n".join(context_lines)
    )

    try:
        resp = httpx.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": settings.anthropic_api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": settings.anthropic_model,
                "max_tokens": 1000,
                "messages": [{"role": "user", "content": prompt}],
            },
            timeout=30.0,
        )
        if resp.status_code != 200:
            return None
        raw = resp.json()["content"][0]["text"]
        match = re.search(r"\[.*\]", raw, re.DOTALL)
        if not match:
            return None
        data = json.loads(match.group(0))
        return data if isinstance(data, list) else None
    except Exception:
        return None


def create_review_with_outline(
    db: Session,
    project_id: str,
    title: str,
    structure: str,
    citation_style: str,
    explain_mode: str,
) -> Review:
    review = Review(
        project_id=project_id,
        title=title.strip(),
        structure=structure,
        citation_style=citation_style,
        explain_mode=explain_mode,
        status="outline",
    )
    db.add(review)
    db.flush()

    headings = OUTLINE_TEMPLATES.get(structure, OUTLINE_TEMPLATES["assignment"])
    for order, heading in enumerate(headings, start=1):
        db.add(ReviewSection(review_id=review.id, heading=heading, order=order))

    db.commit()
    db.refresh(review)
    return review


def generate_section_sentences(
    db: Session,
    review: Review,
    section: ReviewSection,
) -> tuple[list[ReviewSentence], int]:
    """Retrieve passages, generate cited sentences, filter unsupported claims, preserve edits."""
    papers = (
        db.execute(
            select(Paper)
            .where(Paper.project_id == review.project_id, Paper.parse_status == "ready")
            .order_by(Paper.created_at)
        )
        .scalars()
        .all()
    )
    paper_map = {p.id: p for p in papers}
    paper_index_map = {p.id: idx for idx, p in enumerate(papers, start=1)}
    paper_ids = list(paper_map.keys())
    passages = (
        db.execute(select(Passage).where(Passage.paper_id.in_(paper_ids))).scalars().all()
        if paper_ids
        else []
    )
    ensure_passage_embeddings(passages)
    valid_ids = {p.id for p in passages}

    query = _query_for_heading(section.heading)
    retrieved = retrieve_top_passages(query, passages, top_k=6, min_score=0.05)

    # Preserve user-edited sentences; remove only unedited AI sentences before regenerating
    existing = (
        db.execute(select(ReviewSentence).where(ReviewSentence.section_id == section.id))
        .scalars()
        .all()
    )
    preserved: list[ReviewSentence] = []
    for row in existing:
        if row.user_edited:
            preserved.append(row)
        else:
            db.delete(row)
    db.flush()

    if not retrieved:
        review.status = "drafting"
        db.commit()
        return preserved, 0

    raw_candidates = _try_claude_section(
        section.heading,
        retrieved,
        paper_map,
        paper_index_map,
        review.citation_style,
        review.explain_mode,
    )
    if raw_candidates is None:
        raw_candidates = []
        seen_papers: set[str] = set()
        for psg, _score in retrieved:
            paper = paper_map.get(psg.paper_id)
            if not paper:
                continue
            # Prefer diversity across papers first
            if len(seen_papers) < min(4, len(paper_map)) and paper.id in seen_papers:
                continue
            seen_papers.add(paper.id)
            sentence_text = _sentence_for_passage(
                paper,
                psg,
                review.citation_style,
                paper_index_map[paper.id],
                review.explain_mode,
            )
            raw_candidates.append({"text": sentence_text, "passage_ids": [psg.id]})
            if len(raw_candidates) >= 4:
                break

    verified, dropped_count = verify_and_filter_sentences(raw_candidates, valid_ids)

    saved: list[ReviewSentence] = list(preserved)
    for item in verified:
        row = ReviewSentence(
            section_id=section.id,
            text=item.text,
            passage_ids=item.passage_ids,
            verified=item.verified,
            user_edited=False,
        )
        db.add(row)
        saved.append(row)

    review.status = "ready"
    db.commit()
    for row in saved:
        db.refresh(row)
    return saved, dropped_count


def rewrite_sentence_grounded(
    text: str,
    mode: str,
    passages: list[Passage],
) -> str:
    """Grounded rewrite (simplify / expand / shorten) keeping verified passage IDs intact."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    if mode == "shorten":
        # Keep core claim + trailing citation if present
        cite_match = re.search(r"(\([^)]+\)|\[\d+\])\.$", cleaned)
        cite = f" {cite_match.group(1)}." if cite_match else "."
        words = cleaned.split()
        if len(words) <= 18:
            return cleaned
        return " ".join(words[:18]).rstrip(".,;") + "…" + cite
    if mode == "simplify":
        out = re.sub(r"^Empirical evidence from [^,]+,\s*", "This study shows that ", cleaned)
        out = re.sub(r"^According to [^,]+,\s*", "The authors found that ", out)
        return out
    if mode == "expand":
        if passages:
            extra = re.sub(r"\s+", " ", passages[0].text).strip()
            return (
                f"{cleaned} Specifically, the underlying source passage "
                f'({passages[0].section}, p. {passages[0].page}) states: "{extra}"'
            )
        return cleaned
    return cleaned
