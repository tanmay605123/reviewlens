"""Tests for Phase 8 Razorpay webhook HMAC verification, data export, and delete-all-data."""

import hashlib
import hmac
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import database, security
from app.config import get_settings
from app.main import app


@pytest.fixture()
def billing_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "billing.db"
    storage_dir = tmp_path / "storage"
    monkeypatch.setenv("SQLITE_PATH", str(db_file))
    monkeypatch.setenv("STORAGE_LOCAL_DIR", str(storage_dir))
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("RAZORPAY_WEBHOOK_SECRET", "test-wh-secret-123")
    get_settings.cache_clear()
    security.auth_limiter.reset()
    security.upload_limiter.reset()
    database.configure_database(f"sqlite:///{db_file}")
    database.init_db()
    with TestClient(app) as client:
        yield client
    get_settings.cache_clear()


def _sign_in(client: TestClient, email: str) -> tuple[str, dict[str, str]]:
    dev_token = client.post("/api/v1/auth/magic-link", json={"email": email}).json()["devToken"]
    verify = client.post("/api/v1/auth/verify", json={"token": dev_token}).json()
    return verify["user"]["id"], {"Authorization": f"Bearer {verify['accessToken']}"}


def _sign_body(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()


def test_razorpay_webhook_signature_and_plan_upgrade(billing_client: TestClient) -> None:
    user_id, headers = _sign_in(billing_client, "pro@iit.example.in")

    sub_before = billing_client.get("/api/v1/billing/subscription", headers=headers).json()
    assert sub_before["plan"] == "free"
    assert sub_before["maxProjects"] == 3

    payload = json.dumps(
        {
            "event": "subscription.activated",
            "payload": {
                "subscription": {
                    "entity": {
                        "id": "sub_rzp_001",
                        "notes": {"user_id": user_id, "plan": "student"},
                    }
                }
            },
        }
    ).encode("utf-8")

    # Forged signature must be rejected
    bad = billing_client.post(
        "/api/v1/billing/webhooks/razorpay",
        content=payload,
        headers={"X-Razorpay-Signature": "invalid", "Content-Type": "application/json"},
    )
    assert bad.status_code == 401

    # Valid HMAC upgrades plan to student
    sig = _sign_body("test-wh-secret-123", payload)
    ok = billing_client.post(
        "/api/v1/billing/webhooks/razorpay",
        content=payload,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert ok.status_code == 200
    sub_after = billing_client.get("/api/v1/billing/subscription", headers=headers).json()
    assert sub_after["plan"] == "student"
    assert sub_after["maxProjects"] is None

    # Cancellation reverts to free
    cancel_payload = json.dumps(
        {
            "event": "subscription.cancelled",
            "payload": {
                "subscription": {"entity": {"id": "sub_rzp_001", "notes": {"user_id": user_id}}}
            },
        }
    ).encode("utf-8")
    cancel_sig = _sign_body("test-wh-secret-123", cancel_payload)
    billing_client.post(
        "/api/v1/billing/webhooks/razorpay",
        content=cancel_payload,
        headers={"X-Razorpay-Signature": cancel_sig, "Content-Type": "application/json"},
    )
    assert (
        billing_client.get("/api/v1/billing/subscription", headers=headers).json()["plan"] == "free"
    )


def test_privacy_export_activity_log_and_delete_all(billing_client: TestClient) -> None:
    _, headers = _sign_in(billing_client, "privacy@iit.example.in")
    billing_client.post("/api/v1/projects/demo", headers=headers)

    exported = billing_client.get("/api/v1/account/export-data", headers=headers)
    assert exported.status_code == 200
    bundle = exported.json()
    assert bundle["user"]["email"] == "privacy@iit.example.in"
    assert len(bundle["projects"]) == 1
    assert len(bundle["papers"]) == 5

    log_res = billing_client.get("/api/v1/account/activity-log", headers=headers)
    assert log_res.status_code == 200

    deleted = billing_client.delete("/api/v1/account/delete-all-data", headers=headers)
    assert deleted.status_code == 200
    assert billing_client.get("/api/v1/projects", headers=headers).json() == []
