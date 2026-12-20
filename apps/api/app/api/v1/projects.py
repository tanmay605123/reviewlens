"""Projects CRUD and starter demo project seeding (/api/v1/projects)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.auth import ensure_personal_workspace
from app.database import get_db
from app.models import Paper, Project, User, WorkspaceMember
from app.security import get_current_user
from app.services.demo_seed import seed_demo_project

router = APIRouter(prefix="/projects", tags=["projects"])

FREE_MAX_PROJECTS = 3


class ProjectCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=250)
    description: str = Field(default="", max_length=2000)
    goal: str = Field(default="assignment", pattern="^(assignment|thesis|journal|survey|prisma)$")
    citationStyle: str = Field(default="APA", pattern="^(APA|IEEE|MLA|Harvard|Chicago)$")
    explainMode: str = Field(default="standard", pattern="^(simple|standard|expert)$")


class ProjectUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=250)
    description: str | None = Field(default=None, max_length=2000)
    goal: str | None = Field(default=None, pattern="^(assignment|thesis|journal|survey|prisma)$")
    citationStyle: str | None = Field(default=None, pattern="^(APA|IEEE|MLA|Harvard|Chicago)$")
    explainMode: str | None = Field(default=None, pattern="^(simple|standard|expert)$")


class ProjectOut(BaseModel):
    id: str
    workspaceId: str
    title: str
    description: str
    goal: str
    citationStyle: str
    explainMode: str
    isDemo: bool
    paperCount: int
    createdAt: str
    updatedAt: str


def user_workspace_ids(db: Session, user_id: str) -> list[str]:
    rows = db.execute(
        select(WorkspaceMember.workspace_id).where(WorkspaceMember.user_id == user_id)
    ).scalars()
    return list(rows)


def assert_project_access(db: Session, user: User, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    ws_ids = user_workspace_ids(db, user.id)
    if project.workspace_id not in ws_ids:
        raise HTTPException(status_code=403, detail="Access denied for this project.")
    return project


def serialize_project(db: Session, project: Project) -> ProjectOut:
    count = (
        db.execute(select(func.count(Paper.id)).where(Paper.project_id == project.id)).scalar() or 0
    )
    return ProjectOut(
        id=project.id,
        workspaceId=project.workspace_id,
        title=project.title,
        description=project.description,
        goal=project.goal,
        citationStyle=project.citation_style,
        explainMode=project.explain_mode,
        isDemo=project.is_demo,
        paperCount=int(count),
        createdAt=project.created_at.isoformat(),
        updatedAt=project.updated_at.isoformat(),
    )


@router.get("", response_model=list[ProjectOut])
def list_projects(
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> list[ProjectOut]:
    ws_ids = user_workspace_ids(db, user.id)
    if not ws_ids:
        ws = ensure_personal_workspace(db, user)
        ws_ids = [ws.id]
    projects = (
        db.execute(
            select(Project)
            .where(Project.workspace_id.in_(ws_ids))
            .order_by(Project.updated_at.desc())
        )
        .scalars()
        .all()
    )
    return [serialize_project(db, p) for p in projects]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    body: ProjectCreateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ProjectOut:
    ws = ensure_personal_workspace(db, user)
    if user.plan == "free":
        non_demo_count = (
            db.execute(
                select(func.count(Project.id)).where(
                    Project.workspace_id == ws.id, Project.is_demo.is_(False)
                )
            ).scalar()
            or 0
        )
        if non_demo_count >= FREE_MAX_PROJECTS:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Free plan supports up to 3 projects. "
                    "Upgrade to Student for unlimited projects."
                ),
            )

    project = Project(
        workspace_id=ws.id,
        title=body.title.strip(),
        description=body.description.strip(),
        goal=body.goal,
        citation_style=body.citationStyle,
        explain_mode=body.explainMode,
        is_demo=False,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return serialize_project(db, project)


@router.post("/demo", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_demo_project(
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ProjectOut:
    ws = ensure_personal_workspace(db, user)
    project = seed_demo_project(db, ws.id)
    return serialize_project(db, project)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ProjectOut:
    project = assert_project_access(db, user, project_id)
    return serialize_project(db, project)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: str,
    body: ProjectUpdateRequest,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> ProjectOut:
    project = assert_project_access(db, user, project_id)
    if body.title is not None:
        project.title = body.title.strip()
    if body.description is not None:
        project.description = body.description.strip()
    if body.goal is not None:
        project.goal = body.goal
    if body.citationStyle is not None:
        project.citation_style = body.citationStyle
    if body.explainMode is not None:
        project.explain_mode = body.explainMode
    db.commit()
    db.refresh(project)
    return serialize_project(db, project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: str,
    user: User = Depends(get_current_user),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> None:
    project = assert_project_access(db, user, project_id)
    db.delete(project)
    db.commit()
