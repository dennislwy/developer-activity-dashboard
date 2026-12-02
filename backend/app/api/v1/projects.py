"""Tracked project catalog endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentAdmin, CurrentUser, DbSession
from app.domains.projects.schemas import (
    ProjectCreateRequest,
    ProjectListResponse,
    ProjectResponse,
    ProjectUpdateRequest,
)
from app.domains.projects.service import ProjectService

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=ProjectListResponse)
async def list_projects(
    session: DbSession,
    _user: CurrentUser,
    include_inactive: Annotated[bool, Query()] = False,
) -> ProjectListResponse:
    """Return tracked projects with repository paths and chart colours."""
    service = ProjectService(session)
    return await service.list_projects(include_inactive=include_inactive)


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> ProjectResponse:
    """Register a GitLab repository as a tracked dashboard project."""
    service = ProjectService(session)
    return await service.create_project(payload)


@router.patch("/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> ProjectResponse:
    """Update tracked project metadata or active state."""
    service = ProjectService(session)
    return await service.update_project(project_id, payload)
