"""Phase 5 REST endpoints: verify, bias scanner, claims, head-to-head, originality."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.projects import assert_project_access
from app.database import get_db
from app.models import Paper, Passage, Review, User
from app.security import get_current_user
from app.services.trust import (
    analyze_project_claims,
    compute_originality_check,
    get_project_claims_payload,
    head_to_head_compare,
    scan_paper_biases,
    verify_paper_reference,
)

router = APIRouter(tags=["trust"])


class ClaimCreateRequest(BaseModel):
    statement: str = Field(min_length=5, max_length=300)


@router.post("/papers/{paper_id}/verify")
def verify_single_paper(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    return verify_paper_reference(db, paper)


@router.post("/projects/{project_id}/verify-all")
def verify_all_papers(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    assert_project_access(db, user, project_id)
    papers = db.execute(select(Paper).where(Paper.project_id == project_id)).scalars().all()
    return [verify_paper_reference(db, p) for p in papers]


@router.get("/papers/{paper_id}/trust-report")
def get_paper_trust_report(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    passages = db.execute(select(Passage).where(Passage.paper_id == paper.id)).scalars().all()
    return {
        "paperId": paper.id,
        "title": paper.title,
        "verifiedReference": paper.verified_reference,
        "retractedAlert": paper.retracted_alert,
        "qualityScore": paper.quality_score,
        "reproducibility": paper.reproducibility or {},
        "biasFindings": scan_paper_biases(paper, passages),
    }


@router.get("/projects/{project_id}/claims")
def list_claims(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    assert_project_access(db, user, project_id)
    return get_project_claims_payload(db, project_id)


@router.post("/projects/{project_id}/claims/analyze")
def analyze_claims(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    assert_project_access(db, user, project_id)
    return analyze_project_claims(db, project_id)


@router.post("/projects/{project_id}/claims")
def add_custom_claim(
    project_id: str,
    body: ClaimCreateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    assert_project_access(db, user, project_id)
    return analyze_project_claims(db, project_id, custom_statement=body.statement)


@router.get("/projects/{project_id}/compare/head-to-head")
def get_head_to_head(
    project_id: str,
    paper_a: str = Query(...),
    paper_b: str = Query(...),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    pa = db.get(Paper, paper_a)
    pb = db.get(Paper, paper_b)
    if pa is None or pb is None or pa.project_id != project_id or pb.project_id != project_id:
        raise HTTPException(status_code=404, detail="Selected papers not found in project.")
    return head_to_head_compare(db, pa, pb)


@router.post("/reviews/{review_id}/originality-check")
def check_review_originality(
    review_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail="Review not found.")
    assert_project_access(db, user, review.project_id)
    return compute_originality_check(db, review)
