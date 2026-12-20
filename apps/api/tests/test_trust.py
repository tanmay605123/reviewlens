"""Unit and integration tests for Phase 5 trust layer, verification, claims, head-to-head & originality."""

from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app import database, security
from app.config import get_settings
from app.main import app
from app.models import Paper, Passage
from app.services.trust import detect_predatory_venue, scan_paper_biases


def test_predatory_and_bias_scanner() -> None:
    assert detect_predatory_venue("International Journal of Advanced Research in Science") is True
    assert detect_predatory_venue("IEEE Transactions on Sustainable Energy") is False

    paper = Paper(
        project_id="p",
        title="Retracted Study on Solar Arrays",
        venue="Global Journal of Energy",
        reproducibility={
            "codeAvailable": False,
            "datasetAvailable": False,
            "sampleSizeReported": True,
            "baselinesIncluded": True,
            "statisticalTestsReported": False,
        },
        retracted_alert=False,
    )
    psg = Passage(
        id="PX-1",
        paper_id="p",
        section="Dataset",
        page=4,
        text="Evaluated on a single rooftop array with proprietary data unavailable due to NDA.",
        token_count=15,
    )
    findings = scan_paper_biases(paper, [psg])
    codes = {f["code"] for f in findings}
    assert "no_code" in codes
    assert "private_dataset" in codes
    assert "no_stat_tests" in codes
    assert "single_site" in codes
    assert "retracted" in codes
    assert "predatory_venue" in codes


@pytest.fixture()
def trust_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "trust.db"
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


def test_crossref_verification_mocked_and_retraction_alert(trust_client: TestClient) -> None:
    headers = _sign_in(trust_client, "trust@iit.example.in")
    demo = trust_client.post("/api/v1/projects/demo", headers=headers).json()
    papers = trust_client.get(f"/api/v1/projects/{demo['id']}/papers", headers=headers).json()
    paper_id = papers[0]["id"]

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "message": {
            "DOI": "10.1109/demo.2024.001",
            "update-to": [{"type": "retraction"}],
        }
    }
    with patch("app.services.trust.httpx.get", return_value=mock_resp):
        res = trust_client.post(f"/api/v1/papers/{paper_id}/verify", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["verified"] is True
    assert body["registry"] == "crossref"
    assert body["retracted"] is True


def test_claims_head_to_head_and_originality_check(trust_client: TestClient) -> None:
    headers = _sign_in(trust_client, "scholar@iit.example.in")
    project_id = trust_client.post("/api/v1/projects/demo", headers=headers).json()["id"]

    # Build matrix first so extractions exist for head-to-head
    trust_client.post(f"/api/v1/projects/{project_id}/matrix/build", headers=headers)
    papers = trust_client.get(f"/api/v1/projects/{project_id}/papers", headers=headers).json()

    # Claims analysis detects contradiction across the 5 demo papers (e.g. stat tests & 24h vs 6h)
    claims = trust_client.post(f"/api/v1/projects/{project_id}/claims/analyze", headers=headers)
    assert claims.status_code == 200
    claim_list = claims.json()
    assert len(claim_list) == 4
    statuses = {c["consensusStatus"] for c in claim_list}
    assert "contradiction" in statuses

    # Custom claim
    custom = trust_client.post(
        f"/api/v1/projects/{project_id}/claims",
        headers=headers,
        json={"statement": "Monsoon cloud cover affects forecasting accuracy"},
    )
    assert custom.status_code == 200
    assert len(custom.json()) == 5

    # Head-to-head comparison
    h2h = trust_client.get(
        f"/api/v1/projects/{project_id}/compare/head-to-head"
        f"?paper_a={papers[0]['id']}&paper_b={papers[1]['id']}",
        headers=headers,
    )
    assert h2h.status_code == 200
    assert len(h2h.json()["rows"]) == 7

    # Trust report
    report = trust_client.get(f"/api/v1/papers/{papers[2]['id']}/trust-report", headers=headers)
    assert report.status_code == 200
    assert isinstance(report.json()["biasFindings"], list)

    # Originality check on a generated review (local synthesizer quotes closely -> flags overlap!)
    rev = trust_client.post(
        f"/api/v1/projects/{project_id}/reviews",
        headers=headers,
        json={"title": "Trust Check Draft", "structure": "journal", "citationStyle": "APA"},
    ).json()
    trust_client.post(f"/api/v1/reviews/{rev['id']}/generate-all", headers=headers)
    orig = trust_client.post(f"/api/v1/reviews/{rev['id']}/originality-check", headers=headers)
    assert orig.status_code == 200
    assert orig.json()["totalSentences"] >= 3
