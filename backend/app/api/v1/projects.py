"""Tracked project catalog endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import CurrentAdmin, CurrentUser, DbSession
from app.domains.projects.schemas import (
    ProjectCreateRequest,
    ProjectGroupListResponse,
    ProjectGroupUpdateRequest,
    ProjectGroupUpdateResponse,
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


@router.get("/groups", response_model=ProjectGroupListResponse)
async def list_project_groups(
    session: DbSession,
    _user: CurrentUser,
) -> ProjectGroupListResponse:
    """Return synced GitLab groups and subgroups for hierarchical project views."""
    service = ProjectService(session)
    return await service.list_groups()


@router.patch("/groups/{group_id}", response_model=ProjectGroupUpdateResponse)
async def update_project_group(
    group_id: uuid.UUID,
    payload: ProjectGroupUpdateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> ProjectGroupUpdateResponse:
    """Update per-group file exclusion rules and recalculate descendant projects locally."""
    service = ProjectService(session)
    return await service.update_group(group_id, payload)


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


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: uuid.UUID,
    session: DbSession,
    _admin: CurrentAdmin,
) -> Response:
    """Delete a tracked project along with its ingested commits and sync history."""
    service = ProjectService(session)
    await service.delete_project(project_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
