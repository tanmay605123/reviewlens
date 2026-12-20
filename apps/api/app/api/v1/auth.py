"""Authentication and onboarding endpoints (/api/v1/auth)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import MagicLinkToken, Subscription, User, Workspace, WorkspaceMember
from app.security import (
    create_access_token,
    generate_magic_token,
    get_current_user,
    hash_token,
    rate_limit_auth,
)

router = APIRouter(prefix="/auth", tags=["auth"])

LEVEL_DEFAULTS = {
    "school": ("APA", "simple"),
    "ug": ("IEEE", "simple"),
    "pg": ("APA", "standard"),
    "phd": ("IEEE", "expert"),
    "researcher": ("APA", "expert"),
}


class MagicLinkRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)


class MagicLinkResponse(BaseModel):
    message: str
    email: str
    devToken: str | None = None
    expiresInMinutes: int = 15


class VerifyMagicLinkRequest(BaseModel):
    token: str = Field(min_length=10, max_length=256)


class UserProfile(BaseModel):
    id: str
    email: str
    fullName: str
    academicLevel: str
    defaultGoal: str
    defaultCitationStyle: str
    explainMode: str
    language: str
    plan: str
    onboardingCompleted: bool
    createdAt: str


class AuthTokenResponse(BaseModel):
    accessToken: str
    tokenType: str = "bearer"
    user: UserProfile


class OnboardingRequest(BaseModel):
    fullName: str | None = Field(default=None, max_length=200)
    academicLevel: str = Field(pattern="^(school|ug|pg|phd|researcher)$")
    defaultGoal: str = Field(pattern="^(assignment|thesis|journal|survey|prisma)$")
    language: str = Field(default="en", pattern="^(en|hi)$")


def serialize_user(user: User) -> UserProfile:
    return UserProfile(
        id=user.id,
        email=user.email,
        fullName=user.full_name,
        academicLevel=user.academic_level,
        defaultGoal=user.default_goal,
        defaultCitationStyle=user.default_citation_style,
        explainMode=user.explain_mode,
        language=user.language,
        plan=user.plan,
        onboardingCompleted=user.onboarding_completed,
        createdAt=user.created_at.isoformat(),
    )


def ensure_personal_workspace(db: Session, user: User) -> Workspace:
    member = db.execute(
        select(WorkspaceMember).where(
            WorkspaceMember.user_id == user.id, WorkspaceMember.role == "owner"
        )
    ).scalar_one_or_none()
    if member:
        ws = db.get(Workspace, member.workspace_id)
        if ws:
            return ws

    ws = Workspace(
        name=f"{user.full_name or user.email.split('@')[0]}'s Workspace",
        owner_id=user.id,
        plan=user.plan,
    )
    db.add(ws)
    db.flush()
    db.add(WorkspaceMember(workspace_id=ws.id, user_id=user.id, role="owner"))
    db.commit()
    db.refresh(ws)
    return ws


@router.post(
    "/magic-link",
    response_model=MagicLinkResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def request_magic_link(body: MagicLinkRequest, db: Session = Depends(get_db)) -> MagicLinkResponse:  # noqa: B008
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    raw_token, token_hash = generate_magic_token()
    expires_at = datetime.now(UTC) + timedelta(minutes=15)
    db.add(MagicLinkToken(email=email, token_hash=token_hash, expires_at=expires_at))
    db.commit()

    is_dev = get_settings().app_env.lower() in {"development", "test", "local"}
    return MagicLinkResponse(
        message=(
            "Sign-in link generated. Use the dev token below in local mode."
            if is_dev
            else "Check your email for a magic sign-in link."
        ),
        email=email,
        devToken=raw_token if is_dev else None,
        expiresInMinutes=15,
    )


@router.post(
    "/verify",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def verify_magic_link(
    body: VerifyMagicLinkRequest,
    db: Session = Depends(get_db),  # noqa: B008
) -> AuthTokenResponse:
    token_hash = hash_token(body.token.strip())
    record = db.execute(
        select(MagicLinkToken).where(MagicLinkToken.token_hash == token_hash)
    ).scalar_one_or_none()
    if record is None or record.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Magic link token is invalid or already used.",
        )
    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=UTC)
    if expires < datetime.now(UTC):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Magic link token has expired.",
        )

    record.used_at = datetime.now(UTC)
    user = db.execute(select(User).where(User.email == record.email)).scalar_one_or_none()
    if user is None:
        user = User(email=record.email, full_name=record.email.split("@")[0])
        db.add(user)
        db.flush()
        db.add(Subscription(user_id=user.id, plan="free", status="active"))
    db.commit()
    db.refresh(user)
    ensure_personal_workspace(db, user)

    jwt_token = create_access_token(user.id, user.email)
    return AuthTokenResponse(accessToken=jwt_token, user=serialize_user(user))


@router.get("/me", response_model=UserProfile)
def get_me(user: User = Depends(get_current_user)) -> UserProfile:  # noqa: B008
    return serialize_user(user)


@router.patch("/onboarding", response_model=UserProfile)
def complete_onboarding(
    body: OnboardingRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> UserProfile:
    citation_style, explain_mode = LEVEL_DEFAULTS.get(body.academicLevel, ("APA", "standard"))
    if body.fullName is not None:
        user.full_name = body.fullName.strip()
    user.academic_level = body.academicLevel
    user.default_goal = body.defaultGoal
    user.default_citation_style = citation_style
    user.explain_mode = explain_mode
    user.language = body.language
    user.onboarding_completed = True
    db.commit()
    db.refresh(user)
    return serialize_user(user)
