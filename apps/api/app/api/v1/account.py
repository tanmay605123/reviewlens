"""Phase 8 endpoints: Razorpay webhook billing, privacy export, delete-all-data, activity log."""

from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.projects import user_workspace_ids
from app.config import get_settings
from app.database import get_db
from app.models import Comment, Paper, Project, Review, Subscription, UsageEvent, User, Workspace
from app.security import get_current_user
from app.services.storage import delete_user_storage

router = APIRouter(tags=["billing-and-privacy"])


@router.get("/billing/subscription")
def get_subscription_status(
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    sub = db.execute(
        select(Subscription).where(Subscription.user_id == user.id)
    ).scalar_one_or_none()
    ws_ids = user_workspace_ids(db, user.id)
    project_count = (
        db.execute(
            select(func.count(Project.id)).where(
                Project.workspace_id.in_(ws_ids), Project.is_demo.is_(False)
            )
        ).scalar()
        or 0
        if ws_ids
        else 0
    )
    return {
        "plan": user.plan,
        "status": sub.status if sub else "active",
        "razorpaySubscriptionId": sub.razorpay_subscription_id if sub else None,
        "projectsUsed": int(project_count),
        "maxProjects": 3 if user.plan == "free" else None,
        "maxPapersPerProject": 10 if user.plan == "free" else None,
    }


@router.post("/billing/webhooks/razorpay")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, str]:
    """Verify HMAC-SHA256 Razorpay webhook signature and update subscription state server-side."""
    secret = get_settings().razorpay_webhook_secret
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="RAZORPAY_WEBHOOK_SECRET is not configured.",
        )
    raw_body = await request.body()
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not x_razorpay_signature or not hmac.compare_digest(expected, x_razorpay_signature.strip()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Razorpay webhook signature.",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Malformed webhook JSON.") from exc

    event = str(payload.get("event") or "")
    sub_entity = payload.get("payload", {}).get("subscription", {}).get("entity", {}) or {}
    notes = sub_entity.get("notes") or {}
    user_id = str(notes.get("user_id") or "")
    tier = str(notes.get("plan") or "student").lower()
    if tier not in {"free", "student", "team"}:
        tier = "student"

    if user_id:
        user = db.get(User, user_id)
        if user:
            sub = db.execute(
                select(Subscription).where(Subscription.user_id == user.id)
            ).scalar_one_or_none()
            if sub is None:
                sub = Subscription(user_id=user.id, plan="free", status="active")
                db.add(sub)
            if event in {"subscription.activated", "subscription.charged"}:
                user.plan = tier
                sub.plan = tier
                sub.status = "active"
                sub.razorpay_subscription_id = sub_entity.get("id")
            elif event in {"subscription.cancelled", "subscription.halted"}:
                user.plan = "free"
                sub.plan = "free"
                sub.status = "cancelled"
            db.add(
                UsageEvent(
                    user_id=user.id,
                    action=f"razorpay_{event}",
                    metadata_json={"plan": user.plan},
                )
            )
            db.commit()

    return {"status": "ok", "event": event}


@router.get("/account/activity-log")
def get_activity_log(
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    rows = (
        db.execute(
            select(UsageEvent)
            .where(UsageEvent.user_id == user.id)
            .order_by(UsageEvent.created_at.desc())
            .limit(50)
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": r.id,
            "action": r.action,
            "metadata": r.metadata_json or {},
            "createdAt": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/account/export-data")
def export_all_user_data(
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> JSONResponse:
    ws_ids = user_workspace_ids(db, user.id)
    projects = (
        db.execute(select(Project).where(Project.workspace_id.in_(ws_ids))).scalars().all()
        if ws_ids
        else []
    )
    project_ids = [p.id for p in projects]
    papers = (
        db.execute(select(Paper).where(Paper.project_id.in_(project_ids))).scalars().all()
        if project_ids
        else []
    )
    reviews = (
        db.execute(select(Review).where(Review.project_id.in_(project_ids))).scalars().all()
        if project_ids
        else []
    )
    comments = db.execute(select(Comment).where(Comment.user_id == user.id)).scalars().all()

    bundle = {
        "user": {
            "id": user.id,
            "email": user.email,
            "fullName": user.full_name,
            "academicLevel": user.academic_level,
            "defaultGoal": user.default_goal,
            "defaultCitationStyle": user.default_citation_style,
            "plan": user.plan,
            "createdAt": user.created_at.isoformat(),
        },
        "projects": [
            {"id": p.id, "title": p.title, "goal": p.goal, "citationStyle": p.citation_style}
            for p in projects
        ],
        "papers": [
            {"id": p.id, "projectId": p.project_id, "title": p.title, "doi": p.doi, "year": p.year}
            for p in papers
        ],
        "reviews": [
            {"id": r.id, "projectId": r.project_id, "title": r.title, "status": r.status}
            for r in reviews
        ],
        "comments": [{"id": c.id, "body": c.body} for c in comments],
    }
    return JSONResponse(
        content=bundle,
        headers={"Content-Disposition": 'attachment; filename="reviewlens-data-export.json"'},
    )


@router.delete("/account/delete-all-data", status_code=status.HTTP_200_OK)
def delete_all_user_data(
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, str]:
    """Delete all user-owned workspaces, projects, papers, reviews, comments, and PDF files."""
    owned_ws = db.execute(select(Workspace).where(Workspace.owner_id == user.id)).scalars().all()
    for ws in owned_ws:
        db.delete(ws)
    user_comments = db.execute(select(Comment).where(Comment.user_id == user.id)).scalars().all()
    for c in user_comments:
        db.delete(c)
    db.commit()
    delete_user_storage(user.id)
    return {"status": "deleted", "message": "All user projects, papers, and stored PDFs removed."}
