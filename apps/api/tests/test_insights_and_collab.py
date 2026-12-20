"""Integration tests for Phase 6 insights, learning tools, comments, team roles, and share links."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import database, security
from app.config import get_settings
from app.main import app


@pytest.fixture()
def collab_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "collab.db"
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


def test_insights_learning_comments_members_and_share_links(collab_client: TestClient) -> None:
    headers = _sign_in(collab_client, "guide@iit.example.in")
    project_id = collab_client.post("/api/v1/projects/demo", headers=headers).json()["id"]
    collab_client.post(f"/api/v1/projects/{project_id}/matrix/build", headers=headers)
    papers = collab_client.get(f"/api/v1/projects/{project_id}/papers", headers=headers).json()

    # Insights
    ins = collab_client.get(f"/api/v1/projects/{project_id}/insights", headers=headers)
    assert ins.status_code == 200
    data = ins.json()
    assert data["paperCount"] == 5
    assert 0 <= data["crowdednessScore"] <= 100
    assert len(data["trendsByYear"]) >= 3
    assert len(data["gaps"]) >= 2
    assert len(data["graph"]["nodes"]) >= 5
    assert len(data["readingPriority"]) == 5

    # Learning kit
    kit = collab_client.get(f"/api/v1/papers/{papers[0]['id']}/learning-kit", headers=headers)
    assert kit.status_code == 200
    k = kit.json()
    assert len(k["quiz"]) >= 2
    assert len(k["flashcards"]) == 3
    assert len(k["vivaQuestions"]) >= 3
    assert len(k["audioScript"]) > 30

    # Comments
    cmt = collab_client.post(
        f"/api/v1/projects/{project_id}/comments",
        headers=headers,
        json={
            "targetType": "paper",
            "targetId": papers[0]["id"],
            "body": "@supervisor please verify RMSE",
        },
    )
    assert cmt.status_code == 201
    comment_id = cmt.json()["id"]
    assert (
        len(collab_client.get(f"/api/v1/projects/{project_id}/comments", headers=headers).json())
        == 1
    )
    assert (
        collab_client.delete(f"/api/v1/comments/{comment_id}", headers=headers).status_code == 204
    )

    # Workspace members / Supervisor role invite
    inv = collab_client.post(
        f"/api/v1/projects/{project_id}/members",
        headers=headers,
        json={"email": "prof.nair@iit.example.in", "role": "viewer"},
    )
    assert inv.status_code == 201
    assert inv.json()["role"] == "viewer"
    members = collab_client.get(f"/api/v1/projects/{project_id}/members", headers=headers).json()
    assert len(members) == 2

    # Public read-only share link (works without auth!) -> revoke -> 404
    share = collab_client.post(f"/api/v1/projects/{project_id}/share", headers=headers)
    assert share.status_code == 200
    share_token = share.json()["shareToken"]
    public_view = collab_client.get(f"/api/v1/share/{share_token}")
    assert public_view.status_code == 200
    assert "Solar" in public_view.json()["title"]
    assert "owner" not in public_view.json()

    assert (
        collab_client.delete(f"/api/v1/projects/{project_id}/share", headers=headers).status_code
        == 204
    )
    assert collab_client.get(f"/api/v1/share/{share_token}").status_code == 404
