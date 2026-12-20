"""Versioned /api/v1 router combining all Phase 2 endpoints."""

from fastapi import APIRouter
from pydantic import BaseModel

from app.api.v1.account import router as account_router
from app.api.v1.auth import router as auth_router
from app.api.v1.collab import router as collab_router
from app.api.v1.matrix import router as matrix_router
from app.api.v1.papers import router as papers_router
from app.api.v1.projects import router as projects_router
from app.api.v1.reviews import router as reviews_router
from app.api.v1.trust import router as trust_router
from app.config import get_settings

router = APIRouter()


class FeatureFlags(BaseModel):
    databaseMode: str
    jobsMode: str
    aiConfigured: bool
    grobidConfigured: bool


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    environment: str
    features: FeatureFlags


class PlanLimit(BaseModel):
    tier: str
    label: str
    priceInrMonthly: int
    maxProjects: int | None
    maxPapersPerProject: int | None
    highlights: list[str]


@router.get("/health", response_model=HealthResponse, tags=["system"])
async def health_check() -> HealthResponse:
    """Return service health and active backend integration modes."""
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        features=FeatureFlags(
            databaseMode=settings.database_mode,
            jobsMode=settings.jobs_mode,
            aiConfigured=bool(settings.anthropic_api_key),
            grobidConfigured=bool(settings.grobid_url),
        ),
    )


@router.get("/plans", response_model=list[PlanLimit], tags=["billing"])
async def list_plans() -> list[PlanLimit]:
    """Return server-authoritative Razorpay subscription tiers."""
    return [
        PlanLimit(
            tier="free",
            label="Free",
            priceInrMonthly=0,
            maxProjects=3,
            maxPapersPerProject=10,
            highlights=[
                "3 projects, 10 papers each",
                "Evidence-linked matrix",
                "APA & IEEE exports",
            ],
        ),
        PlanLimit(
            tier="student",
            label="Student",
            priceInrMonthly=299,
            maxProjects=None,
            maxPapersPerProject=None,
            highlights=[
                "Unlimited papers & projects",
                "All templates incl. PRISMA",
                "Insights, gaps & tutor mode",
            ],
        ),
        PlanLimit(
            tier="team",
            label="Team / University",
            priceInrMonthly=1499,
            maxProjects=None,
            maxPapersPerProject=None,
            highlights=[
                "Shared workspaces & roles",
                "Supervisor review mode",
                "Admin dashboard",
            ],
        ),
    ]


router.include_router(auth_router)
router.include_router(projects_router)
router.include_router(papers_router)
router.include_router(matrix_router)
router.include_router(reviews_router)
router.include_router(trust_router)
router.include_router(collab_router)
router.include_router(account_router)
