"""Phase 3 endpoints: extractions, comparison matrix, custom columns, Ask, and CSV/XLSX export."""

from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.projects import assert_project_access
from app.database import get_db
from app.models import Extraction, MatrixCell, MatrixColumn, Paper, User
from app.security import get_current_user
from app.services.extraction import extract_paper_fields
from app.services.matrix import (
    ask_the_matrix,
    build_project_matrix,
    ensure_default_columns,
    export_matrix_csv,
    export_matrix_xlsx,
    get_project_matrix_payload,
)

router = APIRouter(tags=["matrix"])


class ExtractionOut(BaseModel):
    id: str
    paperId: str
    field: str
    value: str
    confidence: str
    passageIds: list[str]
    userEdited: bool
    updatedAt: str


class ExtractionUpdateRequest(BaseModel):
    value: str = Field(min_length=1, max_length=4000)
    confidence: str | None = Field(default=None, pattern="^(high|medium|low)$")


class MatrixColumnCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    definition: str = Field(default="", max_length=500)
    weight: float = Field(default=5.0, ge=0.0, le=10.0)


class MatrixCellUpdateRequest(BaseModel):
    value: str = Field(min_length=1, max_length=4000)
    tone: str | None = Field(default=None, pattern="^(strong|limited|weak|not_reported)$")
    confidence: str | None = Field(default=None, pattern="^(high|medium|low)$")


class AskMatrixRequest(BaseModel):
    query: str = Field(min_length=2, max_length=400)


def _serialize_extraction(row: Extraction) -> ExtractionOut:
    return ExtractionOut(
        id=row.id,
        paperId=row.paper_id,
        field=row.field,
        value=row.value,
        confidence=row.confidence,
        passageIds=row.passage_ids or [],
        userEdited=row.user_edited,
        updatedAt=row.updated_at.isoformat(),
    )


@router.post("/papers/{paper_id}/extract", response_model=list[ExtractionOut])
def run_paper_extraction(
    paper_id: str,
    force: bool = Query(default=False),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[ExtractionOut]:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    rows = extract_paper_fields(db, paper, force=force)
    return [_serialize_extraction(r) for r in rows]


@router.get("/papers/{paper_id}/extractions", response_model=list[ExtractionOut])
def get_paper_extractions(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[ExtractionOut]:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    rows = db.execute(select(Extraction).where(Extraction.paper_id == paper.id)).scalars().all()
    return [_serialize_extraction(r) for r in rows]


@router.patch("/extractions/{extraction_id}", response_model=ExtractionOut)
def update_extraction(
    extraction_id: str,
    body: ExtractionUpdateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ExtractionOut:
    ext = db.get(Extraction, extraction_id)
    if ext is None:
        raise HTTPException(status_code=404, detail="Extraction not found.")
    paper = db.get(Paper, ext.paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)

    ext.value = body.value.strip()
    if body.confidence is not None:
        ext.confidence = body.confidence
    ext.user_edited = True
    db.commit()
    db.refresh(ext)
    return _serialize_extraction(ext)


@router.get("/projects/{project_id}/matrix")
def get_matrix(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    return get_project_matrix_payload(db, project_id)


@router.post("/projects/{project_id}/matrix/build")
def rebuild_matrix(
    project_id: str,
    force: bool = Query(default=False),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    return build_project_matrix(db, project_id, force=force)


@router.post("/projects/{project_id}/matrix/columns", status_code=status.HTTP_201_CREATED)
def add_custom_column(
    project_id: str,
    body: MatrixColumnCreateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    ensure_default_columns(db, project_id)
    max_order = (
        db.execute(
            select(func.max(MatrixColumn.order)).where(MatrixColumn.project_id == project_id)
        ).scalar()
        or 0
    )
    key = re.sub(r"[^a-z0-9]+", "_", body.name.lower()).strip("_") or "custom"
    col = MatrixColumn(
        project_id=project_id,
        name=body.name.strip(),
        key=f"custom_{key}_{max_order + 1}",
        definition=body.definition.strip(),
        weight=body.weight,
        order=int(max_order) + 1,
        is_custom=True,
    )
    db.add(col)
    db.commit()
    db.refresh(col)
    return {
        "id": col.id,
        "projectId": col.project_id,
        "name": col.name,
        "key": col.key,
        "definition": col.definition,
        "weight": col.weight,
        "order": col.order,
        "isCustom": col.is_custom,
    }


@router.patch("/matrix/cells/{cell_id}")
def update_matrix_cell(
    cell_id: str,
    body: MatrixCellUpdateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    cell = db.get(MatrixCell, cell_id)
    if cell is None:
        raise HTTPException(status_code=404, detail="Matrix cell not found.")
    paper = db.get(Paper, cell.paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)

    cell.value = body.value.strip()
    if body.tone is not None:
        cell.tone = body.tone
    if body.confidence is not None:
        cell.confidence = body.confidence
    cell.user_edited = True
    db.commit()
    db.refresh(cell)
    return {
        "id": cell.id,
        "paperId": cell.paper_id,
        "columnId": cell.column_id,
        "value": cell.value,
        "tone": cell.tone,
        "confidence": cell.confidence,
        "passageIds": cell.passage_ids or [],
        "warning": cell.warning,
        "userEdited": cell.user_edited,
    }


@router.post("/projects/{project_id}/matrix/ask")
def ask_matrix_endpoint(
    project_id: str,
    body: AskMatrixRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    return ask_the_matrix(db, project_id, body.query)


@router.get("/projects/{project_id}/matrix/export")
def export_matrix_endpoint(
    project_id: str,
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> Response:
    assert_project_access(db, user, project_id)
    payload = get_project_matrix_payload(db, project_id)
    if format == "xlsx":
        data = export_matrix_xlsx(payload)
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="reviewlens-matrix.xlsx"'},
        )
    data = export_matrix_csv(payload)
    return Response(
        content=data,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="reviewlens-matrix.csv"'},
    )
