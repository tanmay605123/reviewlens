"""Smoke tests for Phase 1 FastAPI foundation."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "ReviewLens API"
    assert "features" in payload
    assert payload["features"]["databaseMode"] in {"postgres", "sqlite_fallback"}
    assert response.headers.get("X-Content-Type-Options") == "nosniff"


def test_plans_endpoint() -> None:
    response = client.get("/api/v1/plans")
    assert response.status_code == 200
    plans = response.json()
    assert len(plans) == 3
    assert {p["tier"] for p in plans} == {"free", "student", "team"}
