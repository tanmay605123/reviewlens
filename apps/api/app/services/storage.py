"""Per-user isolated file storage for uploaded PDFs (local backend, S3-ready)."""

from __future__ import annotations

import hashlib
import shutil
from pathlib import Path

from fastapi import HTTPException, status

from app.config import get_settings

PDF_MAGIC_BYTES = b"%PDF-"


def _safe_segment(value: str) -> str:
    cleaned = "".join(ch for ch in value if ch.isalnum() or ch in {"-", "_"})
    if not cleaned:
        raise HTTPException(status_code=400, detail="Invalid storage path identifier.")
    return cleaned


def get_storage_root() -> Path:
    root = Path(get_settings().storage_local_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def validate_pdf_bytes(data: bytes) -> None:
    max_bytes = get_settings().max_upload_mb * 1024 * 1024
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds {get_settings().max_upload_mb} MB limit.",
        )
    if not data.startswith(PDF_MAGIC_BYTES):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only valid PDF files are accepted.",
        )


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def save_user_pdf(user_id: str, project_id: str, paper_id: str, data: bytes) -> str:
    """Save PDF inside an isolated per-user/per-project directory and return relative key."""
    validate_pdf_bytes(data)
    rel_key = f"{_safe_segment(user_id)}/{_safe_segment(project_id)}/{_safe_segment(paper_id)}.pdf"
    root = get_storage_root()
    target = (root / rel_key).resolve()
    if not str(target).startswith(str(root)):
        raise HTTPException(status_code=400, detail="Invalid storage destination.")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return rel_key


def resolve_user_pdf(rel_key: str) -> Path:
    root = get_storage_root()
    target = (root / rel_key).resolve()
    if not str(target).startswith(str(root)) or not target.exists():
        raise HTTPException(status_code=404, detail="PDF file not found.")
    return target


def delete_user_pdf(rel_key: str | None) -> None:
    if not rel_key:
        return
    try:
        path = resolve_user_pdf(rel_key)
        path.unlink(missing_ok=True)
    except HTTPException:
        return


def delete_user_storage(user_id: str) -> None:
    folder = (get_storage_root() / _safe_segment(user_id)).resolve()
    if folder.exists() and str(folder).startswith(str(get_storage_root())):
        shutil.rmtree(folder, ignore_errors=True)
