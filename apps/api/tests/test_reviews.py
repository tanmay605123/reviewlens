"""Unit and integration tests for Phase 4 review generation, source guard, citations & exports."""

import io
from pathlib import Path

import fitz
import pytest
from docx import Document
from fastapi.testclient import TestClient

from app import database, security
from app.config import get_settings
from app.main import app
from app.models import Paper
from app.services.citations import format_inline_citation, format_reference_entry
from app.services.review_generator import verify_and_filter_sentences


def test_no_source_no_sentence_guard() -> None:
    valid_ids = {"P1-DM1-1-01", "P1-DM1-1-02"}
    candidates = [
        {"text": "Grounded finding with valid source.", "passage_ids": ["P1-DM1-1-01"]},
        {"text": "Unsourced claim must be dropped.", "passage_ids": []},
        {"text": "Hallucinated ID claim must be dropped.", "passage_ids": ["FAKE-ID-999"]},
        {
            "text": "Mixed list keeps only valid ID.",
            "passage_ids": ["FAKE-ID-1", "P1-DM1-1-02"],
        },
    ]
    kept, dropped = verify_and_filter_sentences(candidates, valid_ids)
    assert len(kept) == 2
    assert dropped == 2
    assert kept[0].passage_ids == ["P1-DM1-1-01"]
    assert kept[1].passage_ids == ["P1-DM1-1-02"]


def test_citation_styles() -> None:
    paper = Paper(
        project_id="p",
        title="SolarFormer PV Forecasting",
        authors=["A. Sharma", "R. Nair"],
        year=2024,
        venue="IEEE TSE",
        doi="10.1109/demo.2024.001",
    )
    assert format_inline_citation(paper, "APA", 1) == "(Sharma & Nair, 2024)"
    assert format_inline_citation(paper, "IEEE", 3) == "[3]"
    assert format_inline_citation(paper, "Chicago", 1) == "(Sharma & Nair 2024)"
    assert "https://doi.org/10.1109/demo.2024.001" in format_reference_entry(paper, "APA", 1)
    assert format_reference_entry(paper, "IEEE", 2).startswith("[2]")


@pytest.fixture()
def review_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "reviews.db"
    storage_dir = tmp_path / "storage"
    monkeypatch.setenv("SQLITE_PATH", str(db_file))
    monkeypatch.setenv("STORAGE_LOCAL_DIR", str(storage_dir))
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    security.auth_limiter.reset()
    security.upload_limiter.reset()
    database.configure_database(f"sqlite:///{db_file}")
    database.init_db()
    with TestClient(app) as client:
        yield client
    get_settings.cache_clear()


def _sign_in(client: TestClient, email: str) -> dict[str, str]:
    dev_token = client.post("/api/v1/auth/magic-link", json={"email": email}).json()["devToken"]
    token = client.post("/api/v1/auth/verify", json={"token": dev_token}).json()["accessToken"]
    return {"Authorization": f"Bearer {token}"}


def test_review_generation_edit_preservation_and_exports(review_client: TestClient) -> None:
    headers = _sign_in(review_client, "writer@iit.example.in")
    demo = review_client.post("/api/v1/projects/demo", headers=headers)
    project_id = demo.json()["id"]

    created = review_client.post(
        f"/api/v1/projects/{project_id}/reviews",
        headers=headers,
        json={
            "title": "Literature Review: Solar PV Forecasting",
            "structure": "thesis",
            "citationStyle": "IEEE",
            "explainMode": "standard",
        },
    )
    assert created.status_code == 201
    review_id = created.json()["id"]
    assert len(created.json()["sections"]) == 5

    # Generate all sections
    gen = review_client.post(f"/api/v1/reviews/{review_id}/generate-all", headers=headers)
    assert gen.status_code == 200
    data = gen.json()
    valid_passages = set(data["passages"].keys())
    all_sentences = [s for sec in data["sections"] for s in sec["sentences"]]
    assert len(all_sentences) >= 5
    for sent in all_sentences:
        assert sent["verified"] is True
        assert len(sent["passageIds"]) >= 1
        assert all(pid in valid_passages for pid in sent["passageIds"])

    # Edit a sentence -> regenerate section must preserve user edit
    target_section = data["sections"][0]
    target_sent = target_section["sentences"][0]
    patched = review_client.patch(
        f"/api/v1/sentences/{target_sent['id']}",
        headers=headers,
        json={"text": "User-authored thesis synthesis sentence [1]."},
    )
    assert patched.status_code == 200
    assert patched.json()["userEdited"] is True

    regen = review_client.post(
        f"/api/v1/reviews/{review_id}/sections/{target_section['id']}/generate",
        headers=headers,
    )
    assert regen.status_code == 200
    sec_after = next(s for s in regen.json()["sections"] if s["id"] == target_section["id"])
    assert any(
        s["text"] == "User-authored thesis synthesis sentence [1]." and s["userEdited"]
        for s in sec_after["sentences"]
    )

    # Rewrite sentence (shorten) preserves passage IDs
    rw = review_client.post(
        f"/api/v1/sentences/{target_sent['id']}/rewrite",
        headers=headers,
        json={"mode": "shorten"},
    )
    assert rw.status_code == 200
    assert rw.json()["passageIds"] == target_sent["passageIds"]

    # Word (.docx) export parses cleanly
    docx_res = review_client.get(f"/api/v1/reviews/{review_id}/export?format=docx", headers=headers)
    assert docx_res.status_code == 200
    doc = Document(io.BytesIO(docx_res.content))
    full_docx_text = "\n".join(p.text for p in doc.paragraphs)
    assert "Solar PV Forecasting" in full_docx_text
    assert "References" in full_docx_text

    # PDF export parses cleanly via PyMuPDF
    pdf_res = review_client.get(f"/api/v1/reviews/{review_id}/export?format=pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")
    pdf_doc = fitz.open(stream=pdf_res.content, filetype="pdf")
    assert pdf_doc.page_count >= 1
    pdf_doc.close()

    # Markdown, LaTeX, Slides exports
    assert (
        review_client.get(
            f"/api/v1/reviews/{review_id}/export?format=markdown", headers=headers
        ).status_code
        == 200
    )
    tex_res = review_client.get(f"/api/v1/reviews/{review_id}/export?format=latex", headers=headers)
    assert tex_res.status_code == 200
    assert b"\\documentclass" in tex_res.content
    slides_res = review_client.get(
        f"/api/v1/reviews/{review_id}/export?format=slides", headers=headers
    )
    assert slides_res.status_code == 200
    assert b"# Slide Outline:" in slides_res.content
