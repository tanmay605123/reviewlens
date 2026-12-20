"""Papers upload, parsing pipeline, health check, passages, BibTeX & signed PDF URLs."""

from __future__ import annotations

import httpx
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.projects import assert_project_access
from app.config import get_settings
from app.database import SessionLocal, get_db
from app.models import Paper, Passage, UsageEvent, User
from app.security import get_current_user, rate_limit_upload, sign_pdf_token, verify_pdf_token
from app.services.bibtex import parse_bibtex
from app.services.parser import compute_quality_score, parse_pdf_document
from app.services.storage import (
    compute_sha256,
    delete_user_pdf,
    resolve_user_pdf,
    save_user_pdf,
    validate_pdf_bytes,
)

router = APIRouter(tags=["papers"])

FREE_MAX_PAPERS = 10


class PaperOut(BaseModel):
    id: str
    projectId: str
    title: str
    authors: list[str]
    year: int | None
    venue: str | None
    doi: str | None
    arxivId: str | None
    source: str
    hasFile: bool
    parseStatus: str
    parseProgress: int
    parserUsed: str | None
    parseError: str | None
    sectionsFound: list[str]
    healthWarnings: list[str]
    status: str
    tags: list[str]
    pageCount: int | None
    estimatedReadMinutes: int | None
    qualityScore: int
    reproducibility: dict[str, bool]
    verifiedReference: bool
    retractedAlert: bool
    passageCount: int
    createdAt: str


class ParseStatusOut(BaseModel):
    paperId: str
    parseStatus: str
    parseProgress: int
    parserUsed: str | None
    parseError: str | None
    pageCount: int | None
    passageCount: int
    sectionsFound: list[str]
    healthWarnings: list[str]


class PassageOut(BaseModel):
    id: str
    paperId: str
    section: str
    text: str
    page: int
    bbox: dict[str, float] | None
    tokenCount: int


class PaperUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    authors: list[str] | None = None
    year: int | None = Field(default=None, ge=1900, le=2035)
    venue: str | None = Field(default=None, max_length=300)
    doi: str | None = Field(default=None, max_length=200)
    status: str | None = Field(default=None, pattern="^(to_read|reading|included|excluded)$")
    tags: list[str] | None = None
    sectionsFound: list[str] | None = None


class BibtexImportRequest(BaseModel):
    content: str = Field(min_length=5, max_length=200_000)


class SignedUrlOut(BaseModel):
    paperId: str
    url: str
    expiresInSeconds: int


def serialize_paper(db: Session, paper: Paper) -> PaperOut:
    passage_count = (
        db.execute(select(func.count(Passage.id)).where(Passage.paper_id == paper.id)).scalar() or 0
    )
    return PaperOut(
        id=paper.id,
        projectId=paper.project_id,
        title=paper.title,
        authors=paper.authors or [],
        year=paper.year,
        venue=paper.venue,
        doi=paper.doi,
        arxivId=paper.arxiv_id,
        source=paper.source,
        hasFile=bool(paper.file_url),
        parseStatus=paper.parse_status,
        parseProgress=paper.parse_progress,
        parserUsed=paper.parser_used,
        parseError=paper.parse_error,
        sectionsFound=paper.sections_found or [],
        healthWarnings=paper.health_warnings or [],
        status=paper.status,
        tags=paper.tags or [],
        pageCount=paper.page_count,
        estimatedReadMinutes=paper.estimated_read_minutes,
        qualityScore=paper.quality_score,
        reproducibility=paper.reproducibility or {},
        verifiedReference=paper.verified_reference,
        retractedAlert=paper.retracted_alert,
        passageCount=int(passage_count),
        createdAt=paper.created_at.isoformat(),
    )


def _run_parse_job(paper_id: str, fallback_filename: str) -> None:
    """Parse PDF in background task (Celery/RQ-compatible unit of work)."""
    db = SessionLocal()
    try:
        paper = db.get(Paper, paper_id)
        if paper is None or not paper.file_url:
            return

        paper.parse_status = "parsing"
        paper.parse_progress = 30
        paper.parse_error = None
        db.commit()

        pdf_path = resolve_user_pdf(paper.file_url)
        result = parse_pdf_document(pdf_path, paper.id, fallback_filename=fallback_filename)

        # Clear any old passages on reparse
        old_passages = (
            db.execute(select(Passage).where(Passage.paper_id == paper.id)).scalars().all()
        )
        for old in old_passages:
            db.delete(old)
        db.flush()

        for p in result.passages:
            db.add(
                Passage(
                    id=p.id,
                    paper_id=paper.id,
                    section=p.section,
                    text=p.text,
                    page=p.page,
                    bbox=p.bbox,
                    token_count=p.token_count,
                )
            )

        paper.title = result.title
        paper.authors = result.authors
        paper.year = result.year
        paper.doi = result.doi
        paper.arxiv_id = result.arxiv_id
        paper.page_count = result.page_count
        paper.estimated_read_minutes = result.estimated_read_minutes
        paper.parser_used = result.parser_used
        paper.sections_found = result.sections_found
        paper.health_warnings = result.warnings
        paper.reproducibility = result.reproducibility_hints
        paper.quality_score = compute_quality_score(
            result.reproducibility_hints, result.warnings, len(result.passages)
        )
        paper.parse_status = "ready"
        paper.parse_progress = 100
        db.commit()
    except Exception as exc:
        paper = db.get(Paper, paper_id)
        if paper is not None:
            paper.parse_status = "failed"
            paper.parse_progress = 0
            paper.parse_error = str(exc)[:500]
            db.commit()
    finally:
        db.close()


def _clone_cached_passages(db: Session, source_paper: Paper, target_paper: Paper) -> None:
    short = target_paper.id.replace("-", "")[:6].upper()
    existing_passages = (
        db.execute(select(Passage).where(Passage.paper_id == source_paper.id)).scalars().all()
    )
    for idx, p in enumerate(existing_passages, start=1):
        db.add(
            Passage(
                id=f"P{short}-C{idx:03d}",
                paper_id=target_paper.id,
                section=p.section,
                text=p.text,
                page=p.page,
                bbox=p.bbox,
                token_count=p.token_count,
            )
        )
    target_paper.title = source_paper.title
    target_paper.authors = list(source_paper.authors or [])
    target_paper.year = source_paper.year
    target_paper.venue = source_paper.venue
    target_paper.doi = source_paper.doi
    target_paper.arxiv_id = source_paper.arxiv_id
    target_paper.page_count = source_paper.page_count
    target_paper.estimated_read_minutes = source_paper.estimated_read_minutes
    target_paper.parser_used = f"cached:{source_paper.parser_used or 'pymupdf'}"
    target_paper.sections_found = list(source_paper.sections_found or [])
    target_paper.health_warnings = list(source_paper.health_warnings or [])
    target_paper.reproducibility = dict(source_paper.reproducibility or {})
    target_paper.quality_score = source_paper.quality_score
    target_paper.parse_status = "ready"
    target_paper.parse_progress = 100


@router.get("/projects/{project_id}/papers", response_model=list[PaperOut])
def list_papers(
    project_id: str,
    q: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    tag: str | None = Query(default=None),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[PaperOut]:
    assert_project_access(db, user, project_id)
    stmt = select(Paper).where(Paper.project_id == project_id).order_by(Paper.created_at.desc())
    if status_filter:
        stmt = stmt.where(Paper.status == status_filter)
    papers = db.execute(stmt).scalars().all()
    if q:
        needle = q.lower()
        papers = [
            p
            for p in papers
            if needle in p.title.lower()
            or needle in " ".join(p.authors or []).lower()
            or (p.doi and needle in p.doi.lower())
        ]
    if tag:
        papers = [p for p in papers if tag in (p.tags or [])]
    return [serialize_paper(db, p) for p in papers]


@router.post(
    "/projects/{project_id}/papers/upload",
    response_model=list[PaperOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_upload)],
)
async def upload_papers(
    project_id: str,
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),  # noqa: B008
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[PaperOut]:
    project = assert_project_access(db, user, project_id)
    if not files:
        raise HTTPException(status_code=400, detail="Attach at least one PDF file.")

    existing_count = (
        db.execute(select(func.count(Paper.id)).where(Paper.project_id == project.id)).scalar() or 0
    )
    if user.plan == "free" and existing_count + len(files) > FREE_MAX_PAPERS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Free plan allows up to 10 papers per project. "
                "Upgrade to Student for unlimited papers."
            ),
        )

    created: list[Paper] = []
    for upload in files:
        data = await upload.read()
        validate_pdf_bytes(data)
        content_hash = compute_sha256(data)
        filename = upload.filename or "paper.pdf"

        paper = Paper(
            project_id=project.id,
            title=filename.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
            or "Uploaded Paper",
            source="upload",
            content_hash=content_hash,
            parse_status="queued",
            parse_progress=10,
            status="to_read",
        )
        db.add(paper)
        db.flush()

        rel_key = save_user_pdf(user.id, project.id, paper.id, data)
        paper.file_url = rel_key

        # Parse-once cache reuse across user's own already-parsed identical PDFs
        cached = (
            db.execute(
                select(Paper).where(
                    Paper.project_id == project.id,
                    Paper.id != paper.id,
                    Paper.content_hash == content_hash,
                    Paper.parse_status == "ready",
                )
            )
            .scalars()
            .first()
        )
        if cached:
            _clone_cached_passages(db, cached, paper)
            paper.health_warnings = [
                *paper.health_warnings,
                "Duplicate PDF detected (parsed cache reused).",
            ]
        else:
            background_tasks.add_task(_run_parse_job, paper.id, filename)

        db.add(
            UsageEvent(
                user_id=user.id,
                action="paper_upload",
                metadata_json={"projectId": project.id, "paperId": paper.id, "bytes": len(data)},
            )
        )
        created.append(paper)

    db.commit()
    for p in created:
        db.refresh(p)
    return [serialize_paper(db, p) for p in created]


@router.post("/projects/{project_id}/papers/import-bibtex", response_model=list[PaperOut])
def import_bibtex(
    project_id: str,
    body: BibtexImportRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[PaperOut]:
    project = assert_project_access(db, user, project_id)
    entries = parse_bibtex(body.content)
    if not entries:
        raise HTTPException(status_code=400, detail="No valid BibTeX entries found.")

    created: list[Paper] = []
    for entry in entries[:25]:
        paper = Paper(
            project_id=project.id,
            title=entry.title,
            authors=entry.authors,
            year=entry.year,
            venue=entry.venue,
            doi=entry.doi,
            source="bibtex",
            parse_status="ready",
            parse_progress=100,
            parser_used="bibtex",
            health_warnings=["Metadata imported from BibTeX — upload PDF to extract passages."],
            status="to_read",
        )
        db.add(paper)
        created.append(paper)
    db.commit()
    for p in created:
        db.refresh(p)
    return [serialize_paper(db, p) for p in created]


@router.get("/papers/lookup")
async def lookup_paper_metadata(
    q: str = Query(min_length=3, max_length=200),
    user: User = Depends(get_current_user),  # noqa: B008
) -> list[dict[str, object]]:
    """Search Crossref/OpenAlex for real paper metadata (free tier, graceful offline response)."""
    _ = user
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://api.openalex.org/works",
                params={"search": q, "per-page": 5, "mailto": settings.openalex_mailto},
            )
            if resp.status_code != 200:
                return []
            items = resp.json().get("results", [])
            results: list[dict[str, object]] = []
            for item in items:
                authors = [
                    a.get("author", {}).get("display_name", "")
                    for a in item.get("authorships", [])
                    if a.get("author", {}).get("display_name")
                ]
                doi = item.get("doi")
                if isinstance(doi, str) and doi.startswith("https://doi.org/"):
                    doi = doi.replace("https://doi.org/", "")
                results.append(
                    {
                        "title": item.get("display_name") or "Untitled",
                        "authors": authors[:8],
                        "year": item.get("publication_year"),
                        "doi": doi,
                        "venue": (item.get("primary_location") or {})
                        .get("source", {})
                        .get("display_name")
                        if (item.get("primary_location") or {}).get("source")
                        else None,
                        "source": "openalex",
                    }
                )
            return results
    except Exception:
        return []


@router.get("/papers/{paper_id}", response_model=PaperOut)
def get_paper(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> PaperOut:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    return serialize_paper(db, paper)


@router.patch("/papers/{paper_id}", response_model=PaperOut)
def update_paper_health_check(
    paper_id: str,
    body: PaperUpdateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> PaperOut:
    """Allow users to correct extracted title, authors, year, venue, DOI, sections, status, tags."""
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)

    if body.title is not None:
        paper.title = body.title.strip()
    if body.authors is not None:
        paper.authors = [a.strip() for a in body.authors if a.strip()]
    if body.year is not None:
        paper.year = body.year
    if body.venue is not None:
        paper.venue = body.venue.strip() or None
    if body.doi is not None:
        paper.doi = body.doi.strip() or None
    if body.status is not None:
        paper.status = body.status
    if body.tags is not None:
        paper.tags = [t.strip() for t in body.tags if t.strip()]
    if body.sectionsFound is not None:
        paper.sections_found = [s.strip() for s in body.sectionsFound if s.strip()]

    db.commit()
    db.refresh(paper)
    return serialize_paper(db, paper)


@router.delete("/papers/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_paper(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> None:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    file_url = paper.file_url
    db.delete(paper)
    db.commit()
    delete_user_pdf(file_url)


@router.get("/papers/{paper_id}/parse-status", response_model=ParseStatusOut)
def get_parse_status(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ParseStatusOut:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    passage_count = (
        db.execute(select(func.count(Passage.id)).where(Passage.paper_id == paper.id)).scalar() or 0
    )
    return ParseStatusOut(
        paperId=paper.id,
        parseStatus=paper.parse_status,
        parseProgress=paper.parse_progress,
        parserUsed=paper.parser_used,
        parseError=paper.parse_error,
        pageCount=paper.page_count,
        passageCount=int(passage_count),
        sectionsFound=paper.sections_found or [],
        healthWarnings=paper.health_warnings or [],
    )


@router.post("/papers/{paper_id}/reparse", response_model=ParseStatusOut)
def reparse_paper(
    paper_id: str,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ParseStatusOut:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    if not paper.file_url:
        raise HTTPException(status_code=400, detail="No PDF file attached to this paper.")
    paper.parse_status = "queued"
    paper.parse_progress = 10
    db.commit()
    background_tasks.add_task(_run_parse_job, paper.id, f"{paper.title}.pdf")
    return ParseStatusOut(
        paperId=paper.id,
        parseStatus=paper.parse_status,
        parseProgress=paper.parse_progress,
        parserUsed=paper.parser_used,
        parseError=None,
        pageCount=paper.page_count,
        passageCount=0,
        sectionsFound=paper.sections_found or [],
        healthWarnings=paper.health_warnings or [],
    )


@router.get("/papers/{paper_id}/passages", response_model=list[PassageOut])
def list_passages(
    paper_id: str,
    section: str | None = Query(default=None),
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[PassageOut]:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    stmt = select(Passage).where(Passage.paper_id == paper.id).order_by(Passage.page, Passage.id)
    if section:
        stmt = stmt.where(Passage.section == section)
    passages = db.execute(stmt).scalars().all()
    return [
        PassageOut(
            id=p.id,
            paperId=p.paper_id,
            section=p.section,
            text=p.text,
            page=p.page,
            bbox=p.bbox,
            tokenCount=p.token_count,
        )
        for p in passages
    ]


@router.get("/papers/{paper_id}/signed-url", response_model=SignedUrlOut)
def get_signed_pdf_url(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> SignedUrlOut:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    if not paper.file_url:
        raise HTTPException(status_code=404, detail="No PDF file attached to this paper.")
    ttl = 900
    token = sign_pdf_token(paper.id, user.id, ttl_seconds=ttl)
    prefix = get_settings().api_prefix
    return SignedUrlOut(
        paperId=paper.id,
        url=f"{prefix}/papers/{paper.id}/file?uid={user.id}&token={token}",
        expiresInSeconds=ttl,
    )


@router.get("/papers/{paper_id}/file")
def download_signed_pdf(
    paper_id: str,
    uid: str = Query(...),
    token: str = Query(...),
    db: Session = Depends(get_db),  # noqa: B008
) -> FileResponse:
    if not verify_pdf_token(paper_id, uid, token):
        raise HTTPException(status_code=403, detail="Invalid or expired signed PDF link.")
    paper = db.get(Paper, paper_id)
    if paper is None or not paper.file_url:
        raise HTTPException(status_code=404, detail="PDF file not found.")
    if not paper.file_url.startswith(f"{uid}/"):
        raise HTTPException(status_code=403, detail="Access denied for this file.")
    pdf_path = resolve_user_pdf(paper.file_url)
    return FileResponse(path=pdf_path, media_type="application/pdf", filename=f"{paper.id}.pdf")
