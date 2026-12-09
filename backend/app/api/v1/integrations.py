"""Integration provider catalog and GitLab connection management endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import AppSettings, CurrentAdmin, DbSession, GitLabFactoryDep
from app.domains.integrations.schemas import (
    GitLabConnectionCreateRequest,
    GitLabConnectionListResponse,
    GitLabConnectionResponse,
    GitLabConnectionTestResponse,
    GitLabConnectionUpdateRequest,
    GitLabDiscoveredGroupListResponse,
    GitLabDiscoveredProjectListResponse,
    GitLabMetadataSyncResponse,
    GitLabTrackGroupRequest,
    GitLabTrackGroupResponse,
    ProviderListResponse,
)
from app.domains.integrations.service import IntegrationService

router = APIRouter(prefix="/integrations", tags=["integrations"])


@router.get("/providers", response_model=ProviderListResponse)
async def list_providers(
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> ProviderListResponse:
    """List supported integration providers and connection counts."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.list_providers()


@router.get("/gitlab", response_model=GitLabConnectionListResponse)
async def list_gitlab_connections(
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> GitLabConnectionListResponse:
    """List configured GitLab connections without returning access tokens."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.list_gitlab_connections()


@router.post(
    "/gitlab",
    response_model=GitLabConnectionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_gitlab_connection(
    payload: GitLabConnectionCreateRequest,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> GitLabConnectionResponse:
    """Create a GitLab connection with an encrypted write-only access token."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.create_gitlab_connection(payload)


@router.patch("/gitlab/{connection_id}", response_model=GitLabConnectionResponse)
async def update_gitlab_connection(
    connection_id: uuid.UUID,
    payload: GitLabConnectionUpdateRequest,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> GitLabConnectionResponse:
    """Edit a GitLab connection or optionally replace its stored access token."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.update_gitlab_connection(connection_id, payload)


@router.delete("/gitlab/{connection_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_gitlab_connection(
    connection_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> Response:
    """Delete a GitLab connection when no tracked projects are still linked to it."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    await service.delete_gitlab_connection(connection_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/gitlab/{connection_id}/test", response_model=GitLabConnectionTestResponse)
async def test_gitlab_connection(
    connection_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> GitLabConnectionTestResponse:
    """Verify GitLab reachability and read permissions for a connection."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.test_gitlab_connection(connection_id)


@router.get(
    "/gitlab/{connection_id}/projects",
    response_model=GitLabDiscoveredProjectListResponse,
)
async def discover_gitlab_projects(
    connection_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> GitLabDiscoveredProjectListResponse:
    """Discover accessible GitLab repositories for tracking selection."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.discover_gitlab_projects(connection_id, search=search)


@router.get(
    "/gitlab/{connection_id}/groups",
    response_model=GitLabDiscoveredGroupListResponse,
)
async def discover_gitlab_groups(
    connection_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> GitLabDiscoveredGroupListResponse:
    """Discover accessible GitLab groups and subgroups and cache them locally."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.discover_gitlab_groups(connection_id, search=search)


@router.post(
    "/gitlab/{connection_id}/groups/{gitlab_group_id}/track",
    response_model=GitLabTrackGroupResponse,
)
async def track_gitlab_group(
    connection_id: uuid.UUID,
    gitlab_group_id: int,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
    payload: GitLabTrackGroupRequest | None = None,
) -> GitLabTrackGroupResponse:
    """Bulk-track eligible repositories inside a GitLab group and its optional subgroups."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.track_gitlab_group(
        connection_id,
        gitlab_group_id,
        payload or GitLabTrackGroupRequest(),
    )


@router.post(
    "/gitlab/{connection_id}/sync-metadata",
    response_model=GitLabMetadataSyncResponse,
)
async def sync_gitlab_metadata(
    connection_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> GitLabMetadataSyncResponse:
    """Refresh GitLab groups and update moved or renamed tracked project metadata."""
    service = IntegrationService(session, settings, client_factory=client_factory)
    return await service.sync_connection_metadata(connection_id)
