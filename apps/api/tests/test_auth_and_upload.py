"""Integration tests for Phase 2 auth, onboarding, isolation, upload, parsing, and signed URLs."""

from pathlib import Path

import fitz
import pytest
from fastapi.testclient import TestClient

from app import database, security
from app.config import get_settings
from app.main import app


def _build_pdf_bytes(title: str = "Test Academic Paper on Edge AI") -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), title, fontsize=15)
    page.insert_text((72, 100), "Priya Verma and Arjun Mehta", fontsize=11)
    page.insert_text((72, 130), "Abstract", fontsize=13)
    page.insert_text(
        (72, 155),
        "This study benchmarks lightweight transformers on edge microcontrollers using n = 500 samples.",
        fontsize=10,
    )
    page.insert_text((72, 195), "Results", fontsize=13)
    page.insert_text(
        (72, 220),
        "Our model outperforms the baseline by 14 percent with statistical significance (p < 0.05).",
        fontsize=10,
    )
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture()
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test.db"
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


def _sign_in(client: TestClient, email: str) -> tuple[str, dict[str, str]]:
    r1 = client.post("/api/v1/auth/magic-link", json={"email": email})
    assert r1.status_code == 200
    dev_token = r1.json()["devToken"]
    assert dev_token
    r2 = client.post("/api/v1/auth/verify", json={"token": dev_token})
    assert r2.status_code == 200
    token = r2.json()["accessToken"]
    return token, {"Authorization": f"Bearer {token}"}


def test_full_phase2_flow_and_user_isolation(isolated_client: TestClient) -> None:
    # Sign in user A & complete onboarding
    _, headers_a = _sign_in(isolated_client, "student.a@iit.example.in")
    onboard = isolated_client.patch(
        "/api/v1/auth/onboarding",
        headers=headers_a,
        json={
            "fullName": "Asha Student",
            "academicLevel": "phd",
            "defaultGoal": "thesis",
            "language": "hi",
        },
    )
    assert onboard.status_code == 200
    assert onboard.json()["defaultCitationStyle"] == "IEEE"
    assert onboard.json()["explainMode"] == "expert"
    assert onboard.json()["onboardingCompleted"] is True

    # Seed 5-paper demo project
    demo = isolated_client.post("/api/v1/projects/demo", headers=headers_a)
    assert demo.status_code == 201
    assert demo.json()["paperCount"] == 5

    # Create custom project & upload a real PDF
    proj = isolated_client.post(
        "/api/v1/projects",
        headers=headers_a,
        json={"title": "My Solar Review", "goal": "assignment", "citationStyle": "APA"},
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    pdf_bytes = _build_pdf_bytes()
    upload = isolated_client.post(
        f"/api/v1/projects/{project_id}/papers/upload",
        headers=headers_a,
        files={"files": ("edge_ai.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201
    paper_id = upload.json()[0]["id"]

    # Background task already ran synchronously in TestClient
    status_res = isolated_client.get(f"/api/v1/papers/{paper_id}/parse-status", headers=headers_a)
    assert status_res.status_code == 200
    status_data = status_res.json()
    assert status_data["parseStatus"] == "ready"
    assert status_data["passageCount"] >= 2
    assert "Abstract" in status_data["sectionsFound"]
    assert "Results" in status_data["sectionsFound"]

    # Passages contain IDs & bboxes
    passages_res = isolated_client.get(f"/api/v1/papers/{paper_id}/passages", headers=headers_a)
    assert passages_res.status_code == 200
    passages = passages_res.json()
    assert len(passages) >= 2
    assert passages[0]["bbox"] is not None

    # User corrects title & tags in Paper Health Check
    patch_res = isolated_client.patch(
        f"/api/v1/papers/{paper_id}",
        headers=headers_a,
        json={"title": "Corrected Title: Edge AI Study", "status": "included", "tags": ["edge"]},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Corrected Title: Edge AI Study"
    assert patch_res.json()["status"] == "included"

    # Signed PDF URL works and rejects tampered tokens
    signed = isolated_client.get(f"/api/v1/papers/{paper_id}/signed-url", headers=headers_a)
    assert signed.status_code == 200
    signed_url = signed.json()["url"]
    dl = isolated_client.get(signed_url)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")

    bad_dl = isolated_client.get(signed_url + "tampered")
    assert bad_dl.status_code == 403

    # Non-PDF upload rejected
    bad_upload = isolated_client.post(
        f"/api/v1/projects/{project_id}/papers/upload",
        headers=headers_a,
        files={"files": ("fake.pdf", b"not a pdf file", "application/pdf")},
    )
    assert bad_upload.status_code == 400

    # BibTeX import works
    bib_res = isolated_client.post(
        f"/api/v1/projects/{project_id}/papers/import-bibtex",
        headers=headers_a,
        json={"content": "@article{k2025, title={Sample Bib Paper}, author={K. Rao}, year={2025}}"},
    )
    assert bib_res.status_code == 200
    assert bib_res.json()[0]["title"] == "Sample Bib Paper"

    # Cross-user isolation: user B cannot read user A's project or paper
    _, headers_b = _sign_in(isolated_client, "other.user@example.in")
    assert (
        isolated_client.get(f"/api/v1/projects/{project_id}", headers=headers_b).status_code == 403
    )
    assert isolated_client.get(f"/api/v1/papers/{paper_id}", headers=headers_b).status_code == 403
