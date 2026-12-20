"""Unit and integration tests for Phase 3 embeddings, extraction, matrix, fairness, and export."""

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app import database, security
from app.config import get_settings
from app.main import app
from app.services.embeddings import cosine_similarity, embed_text
from app.services.extraction import validate_passage_ids


def test_embeddings_similarity_orders_related_text_higher() -> None:
    q = embed_text("solar forecasting transformer RMSE")
    related = embed_text("patch-based transformer reduces solar PV forecasting RMSE error")
    unrelated = embed_text("medieval history ceramics museum exhibition catalog")
    assert cosine_similarity(q, related) > cosine_similarity(q, unrelated)


def test_validate_passage_ids_strips_hallucinated_ids() -> None:
    valid = {"P1-S1-01", "P1-S2-03"}
    cleaned = validate_passage_ids(["P1-S1-01", "FAKE-999", "P1-S1-01", "P1-S2-03"], valid)
    assert cleaned == ["P1-S1-01", "P1-S2-03"]


@pytest.fixture()
def matrix_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "matrix.db"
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
    r1 = client.post("/api/v1/auth/magic-link", json={"email": email})
    dev_token = r1.json()["devToken"]
    r2 = client.post("/api/v1/auth/verify", json={"token": dev_token})
    return {"Authorization": f"Bearer {r2.json()['accessToken']}"}


def test_matrix_build_fairness_user_edits_ask_and_exports(matrix_client: TestClient) -> None:
    headers = _sign_in(matrix_client, "matrix.tester@iit.example.in")
    demo = matrix_client.post("/api/v1/projects/demo", headers=headers)
    assert demo.status_code == 201
    project_id = demo.json()["id"]

    # Build matrix across all 5 demo papers
    built = matrix_client.post(f"/api/v1/projects/{project_id}/matrix/build", headers=headers)
    assert built.status_code == 200
    data = built.json()
    assert len(data["papers"]) == 5
    assert len(data["columns"]) == 7
    assert len(data["cells"]) == 35
    assert len(data["passages"]) > 10

    # Fair-comparison warnings detect horizon mismatch (6h vs 24h) and private dataset
    warning_categories = {w["category"] for w in data["warnings"]}
    assert "split" in warning_categories
    assert "dataset" in warning_categories

    # User edits a cell -> rebuild with force=True must NOT overwrite it
    target_cell = data["cells"][0]
    patched = matrix_client.patch(
        f"/api/v1/matrix/cells/{target_cell['id']}",
        headers=headers,
        json={"value": "User-verified custom summary", "tone": "strong", "confidence": "high"},
    )
    assert patched.status_code == 200
    assert patched.json()["userEdited"] is True

    rebuilt = matrix_client.post(
        f"/api/v1/projects/{project_id}/matrix/build?force=true", headers=headers
    )
    assert rebuilt.status_code == 200
    after_cell = next(c for c in rebuilt.json()["cells"] if c["id"] == target_cell["id"])
    assert after_cell["value"] == "User-verified custom summary"
    assert after_cell["userEdited"] is True

    # Add custom column & rebuild
    col_res = matrix_client.post(
        f"/api/v1/projects/{project_id}/matrix/columns",
        headers=headers,
        json={
            "name": "Edge Latency",
            "definition": "inference latency ms microcontroller",
            "weight": 7,
        },
    )
    assert col_res.status_code == 201

    # Ask the matrix (natural-language grounded search)
    ask = matrix_client.post(
        f"/api/v1/projects/{project_id}/matrix/ask",
        headers=headers,
        json={"query": "Diebold-Mariano statistical significance"},
    )
    assert ask.status_code == 200
    matches = ask.json()["matches"]
    assert len(matches) >= 1
    assert "Diebold-Mariano" in matches[0]["excerpt"]

    # CSV export
    csv_res = matrix_client.get(
        f"/api/v1/projects/{project_id}/matrix/export?format=csv", headers=headers
    )
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "SolarFormer" in csv_res.text

    # Excel (.xlsx) export
    xlsx_res = matrix_client.get(
        f"/api/v1/projects/{project_id}/matrix/export?format=xlsx", headers=headers
    )
    assert xlsx_res.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_res.content))
    assert "Comparison Matrix" in wb.sheetnames
    assert "Fairness Warnings" in wb.sheetnames
    ws = wb["Comparison Matrix"]
    assert ws.max_row == 6  # 1 header + 5 papers
