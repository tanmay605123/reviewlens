"""Phase 4 endpoints: outline-first reviews, cited generation, rewrite, and multi-format export."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.projects import assert_project_access
from app.database import get_db
from app.models import Paper, Passage, Review, ReviewSection, ReviewSentence, User
from app.security import get_current_user
from app.services.citations import build_reference_list
from app.services.exporter import (
    export_review_docx,
    export_review_latex,
    export_review_markdown,
    export_review_pdf,
    export_review_slides,
)
from app.services.review_generator import (
    create_review_with_outline,
    generate_section_sentences,
    rewrite_sentence_grounded,
)

router = APIRouter(tags=["reviews"])


class ReviewCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=300)
    structure: str = Field(
        default="assignment", pattern="^(assignment|thesis|journal|survey|prisma)$"
    )
    citationStyle: str = Field(default="APA", pattern="^(APA|IEEE|MLA|Harvard|Chicago)$")
    explainMode: str = Field(default="standard", pattern="^(simple|standard|expert)$")


class SentenceUpdateRequest(BaseModel):
    text: str = Field(min_length=3, max_length=4000)


class SentenceRewriteRequest(BaseModel):
    mode: str = Field(pattern="^(simplify|expand|shorten)$")


def _serialize_review(db: Session, review: Review) -> dict[str, Any]:
    sections = (
        db.execute(
            select(ReviewSection)
            .where(ReviewSection.review_id == review.id)
            .order_by(ReviewSection.order)
        )
        .scalars()
        .all()
    )
    section_ids = [s.id for s in sections]
    sentences = (
        db.execute(select(ReviewSentence).where(ReviewSentence.section_id.in_(section_ids)))
        .scalars()
        .all()
        if section_ids
        else []
    )
    papers = (
        db.execute(
            select(Paper).where(Paper.project_id == review.project_id).order_by(Paper.created_at)
        )
        .scalars()
        .all()
    )
    paper_ids = [p.id for p in papers]
    passages = (
        db.execute(select(Passage).where(Passage.paper_id.in_(paper_ids))).scalars().all()
        if paper_ids
        else []
    )
    passages_map = {
        p.id: {
            "id": p.id,
            "paperId": p.paper_id,
            "section": p.section,
            "text": p.text,
            "page": p.page,
            "bbox": p.bbox,
            "tokenCount": p.token_count,
        }
        for p in passages
    }

    sent_by_sec: dict[str, list[dict[str, Any]]] = {}
    for s in sentences:
        sent_by_sec.setdefault(s.section_id, []).append(
            {
                "id": s.id,
                "sectionId": s.section_id,
                "text": s.text,
                "passageIds": s.passage_ids or [],
                "verified": s.verified,
                "userEdited": s.user_edited,
            }
        )

    return {
        "id": review.id,
        "projectId": review.project_id,
        "title": review.title,
        "structure": review.structure,
        "citationStyle": review.citation_style,
        "explainMode": review.explain_mode,
        "status": review.status,
        "updatedAt": review.updated_at.isoformat(),
        "sections": [
            {
                "id": sec.id,
                "reviewId": sec.review_id,
                "heading": sec.heading,
                "order": sec.order,
                "sentences": sent_by_sec.get(sec.id, []),
            }
            for sec in sections
        ],
        "references": build_reference_list(papers, review.citation_style),
        "passages": passages_map,
    }


@router.get("/projects/{project_id}/reviews")
def list_reviews(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    assert_project_access(db, user, project_id)
    reviews = (
        db.execute(
            select(Review).where(Review.project_id == project_id).order_by(Review.updated_at.desc())
        )
        .scalars()
        .all()
    )
    return [_serialize_review(db, r) for r in reviews]


@router.post("/projects/{project_id}/reviews", status_code=status.HTTP_201_CREATED)
def create_review(
    project_id: str,
    body: ReviewCreateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    review = create_review_with_outline(
        db,
        project_id=project_id,
        title=body.title,
        structure=body.structure,
        citation_style=body.citationStyle,
        explain_mode=body.explainMode,
    )
    return _serialize_review(db, review)


@router.get("/reviews/{review_id}")
def get_review(
    review_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail="Review not found.")
    assert_project_access(db, user, review.project_id)
    return _serialize_review(db, review)


@router.post("/reviews/{review_id}/sections/{section_id}/generate")
def generate_section(
    review_id: str,
    section_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail="Review not found.")
    assert_project_access(db, user, review.project_id)
    section = db.get(ReviewSection, section_id)
    if section is None or section.review_id != review.id:
        raise HTTPException(status_code=404, detail="Section not found.")
    _saved, dropped = generate_section_sentences(db, review, section)
    payload = _serialize_review(db, review)
    payload["droppedUnsupportedCount"] = dropped
    return payload


@router.post("/reviews/{review_id}/generate-all")
def generate_all_sections(
    review_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail="Review not found.")
    assert_project_access(db, user, review.project_id)
    sections = (
        db.execute(
            select(ReviewSection)
            .where(ReviewSection.review_id == review.id)
            .order_by(ReviewSection.order)
        )
        .scalars()
        .all()
    )
    total_dropped = 0
    for sec in sections:
        _saved, dropped = generate_section_sentences(db, review, sec)
        total_dropped += dropped
    payload = _serialize_review(db, review)
    payload["droppedUnsupportedCount"] = total_dropped
    return payload


@router.patch("/sentences/{sentence_id}")
def update_sentence(
    sentence_id: str,
    body: SentenceUpdateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    sentence = db.get(ReviewSentence, sentence_id)
    if sentence is None:
        raise HTTPException(status_code=404, detail="Sentence not found.")
    section = db.get(ReviewSection, sentence.section_id)
    review = db.get(Review, section.review_id) if section else None
    if review is None:
        raise HTTPException(status_code=404, detail="Parent review not found.")
    assert_project_access(db, user, review.project_id)

    sentence.text = body.text.strip()
    sentence.user_edited = True
    db.commit()
    db.refresh(sentence)
    return {
        "id": sentence.id,
        "sectionId": sentence.section_id,
        "text": sentence.text,
        "passageIds": sentence.passage_ids or [],
        "verified": sentence.verified,
        "userEdited": sentence.user_edited,
    }


@router.post("/sentences/{sentence_id}/rewrite")
def rewrite_sentence(
    sentence_id: str,
    body: SentenceRewriteRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    sentence = db.get(ReviewSentence, sentence_id)
    if sentence is None:
        raise HTTPException(status_code=404, detail="Sentence not found.")
    section = db.get(ReviewSection, sentence.section_id)
    review = db.get(Review, section.review_id) if section else None
    if review is None:
        raise HTTPException(status_code=404, detail="Parent review not found.")
    assert_project_access(db, user, review.project_id)

    pids = sentence.passage_ids or []
    passages = (
        db.execute(select(Passage).where(Passage.id.in_(pids))).scalars().all() if pids else []
    )
    sentence.text = rewrite_sentence_grounded(sentence.text, body.mode, passages)
    db.commit()
    db.refresh(sentence)
    return {
        "id": sentence.id,
        "sectionId": sentence.section_id,
        "text": sentence.text,
        "passageIds": sentence.passage_ids or [],
        "verified": sentence.verified,
        "userEdited": sentence.user_edited,
    }


@router.get("/reviews/{review_id}/export")
def export_review_endpoint(
    review_id: str,
    format: str = Query(default="docx", pattern="^(docx|pdf|markdown|latex|slides)$"),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> Response:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail="Review not found.")
    assert_project_access(db, user, review.project_id)
    payload = _serialize_review(db, review)

    if format == "docx":
        return Response(
            content=export_review_docx(payload),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": 'attachment; filename="reviewlens-review.docx"'},
        )
    if format == "pdf":
        return Response(
            content=export_review_pdf(payload),
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="reviewlens-review.pdf"'},
        )
    if format == "latex":
        return Response(
            content=export_review_latex(payload),
            media_type="application/x-tex; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="reviewlens-review.tex"'},
        )
    if format == "slides":
        return Response(
            content=export_review_slides(payload),
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="reviewlens-slides.md"'},
        )
    return Response(
        content=export_review_markdown(payload),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="reviewlens-review.md"'},
    )
