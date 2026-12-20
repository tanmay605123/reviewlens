"""Phase 6 REST endpoints: insights, learning kit, comments, workspace roles, and share links."""

from __future__ import annotations

import secrets
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.projects import assert_project_access
from app.database import get_db
from app.models import Comment, Paper, Project, User, WorkspaceMember
from app.security import get_current_user
from app.services.insights import compute_project_insights
from app.services.learning import build_paper_learning_kit
from app.services.matrix import get_project_matrix_payload

router = APIRouter(tags=["insights-and-collab"])


class CommentCreateRequest(BaseModel):
    targetType: str = Field(default="paper", pattern="^(paper|cell|sentence|section)$")
    targetId: str = Field(min_length=1, max_length=80)
    body: str = Field(min_length=1, max_length=2000)


class MemberInviteRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    role: str = Field(default="viewer", pattern="^(owner|editor|viewer)$")


@router.get("/projects/{project_id}/insights")
def get_project_insights(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    return compute_project_insights(db, project_id)


@router.get("/papers/{paper_id}/learning-kit")
def get_paper_learning_kit(
    paper_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail="Paper not found.")
    assert_project_access(db, user, paper.project_id)
    return build_paper_learning_kit(db, paper)


@router.get("/projects/{project_id}/comments")
def list_comments(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    assert_project_access(db, user, project_id)
    rows = (
        db.execute(
            select(Comment)
            .where(Comment.project_id == project_id)
            .order_by(Comment.created_at.desc())
        )
        .scalars()
        .all()
    )
    user_ids = {r.user_id for r in rows}
    users = (
        {u.id: u for u in db.execute(select(User).where(User.id.in_(user_ids))).scalars().all()}
        if user_ids
        else {}
    )
    return [
        {
            "id": r.id,
            "projectId": r.project_id,
            "targetType": r.target_type,
            "targetId": r.target_id,
            "authorName": (users[r.user_id].full_name or users[r.user_id].email)
            if r.user_id in users
            else "Member",
            "body": r.body,
            "createdAt": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/projects/{project_id}/comments", status_code=status.HTTP_201_CREATED)
def add_comment(
    project_id: str,
    body: CommentCreateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    assert_project_access(db, user, project_id)
    comment = Comment(
        project_id=project_id,
        user_id=user.id,
        target_type=body.targetType,
        target_id=body.targetId,
        body=body.body.strip(),
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return {
        "id": comment.id,
        "projectId": comment.project_id,
        "targetType": comment.target_type,
        "targetId": comment.target_id,
        "authorName": user.full_name or user.email,
        "body": comment.body,
        "createdAt": comment.created_at.isoformat(),
    }


@router.delete("/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_comment(
    comment_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> None:
    comment = db.get(Comment, comment_id)
    if comment is None:
        raise HTTPException(status_code=404, detail="Comment not found.")
    assert_project_access(db, user, comment.project_id)
    db.delete(comment)
    db.commit()


@router.get("/projects/{project_id}/members")
def list_workspace_members(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[dict[str, str]]:
    project = assert_project_access(db, user, project_id)
    members = (
        db.execute(
            select(WorkspaceMember).where(WorkspaceMember.workspace_id == project.workspace_id)
        )
        .scalars()
        .all()
    )
    uids = {m.user_id for m in members}
    users = {u.id: u for u in db.execute(select(User).where(User.id.in_(uids))).scalars().all()}
    return [
        {
            "id": m.id,
            "userId": m.user_id,
            "email": users[m.user_id].email if m.user_id in users else "",
            "fullName": users[m.user_id].full_name if m.user_id in users else "",
            "role": m.role,
            "joinedAt": m.joined_at.isoformat(),
        }
        for m in members
    ]


@router.post("/projects/{project_id}/members", status_code=status.HTTP_201_CREATED)
def invite_workspace_member(
    project_id: str,
    body: MemberInviteRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, str]:
    project = assert_project_access(db, user, project_id)
    email = body.email.strip().lower()
    target_user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if target_user is None:
        target_user = User(email=email, full_name=email.split("@")[0])
        db.add(target_user)
        db.flush()

    existing = db.execute(
        select(WorkspaceMember).where(
            WorkspaceMember.workspace_id == project.workspace_id,
            WorkspaceMember.user_id == target_user.id,
        )
    ).scalar_one_or_none()
    if existing:
        existing.role = body.role
        member = existing
    else:
        member = WorkspaceMember(
            workspace_id=project.workspace_id,
            user_id=target_user.id,
            role=body.role,
        )
        db.add(member)
    db.commit()
    db.refresh(member)
    return {
        "id": member.id,
        "userId": target_user.id,
        "email": target_user.email,
        "fullName": target_user.full_name,
        "role": member.role,
        "joinedAt": member.joined_at.isoformat(),
    }


@router.post("/projects/{project_id}/share")
def enable_share_link(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, str]:
    project = assert_project_access(db, user, project_id)
    if not project.share_token:
        project.share_token = secrets.token_urlsafe(24)
        db.commit()
        db.refresh(project)
    return {"projectId": project.id, "shareToken": project.share_token}


@router.delete("/projects/{project_id}/share", status_code=status.HTTP_204_NO_CONTENT)
def revoke_share_link(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> None:
    project = assert_project_access(db, user, project_id)
    project.share_token = None
    db.commit()


@router.get("/share/{share_token}")
def read_public_share(
    share_token: str,
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    """Read-only shared project view (exposes no owner email or raw PDF storage paths)."""
    project = db.execute(
        select(Project).where(Project.share_token == share_token)
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Share link is invalid or revoked.")
    matrix = get_project_matrix_payload(db, project.id)
    return {
        "title": project.title,
        "description": project.description,
        "goal": project.goal,
        "citationStyle": project.citation_style,
        "matrix": matrix,
    }
