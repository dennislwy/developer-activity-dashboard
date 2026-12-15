"""Developer catalog, identity alias, and unmapped author endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import AppSettings, CurrentAdmin, CurrentUser, DbSession, GitLabFactoryDep
from app.domains.developers.schemas import (
    DeveloperAvatarUploadRequest,
    DeveloperCreateRequest,
    DeveloperIdentityCreateRequest,
    DeveloperIdentityResponse,
    DeveloperListResponse,
    DeveloperResponse,
    DeveloperUpdateRequest,
    UnmappedAuthorListResponse,
)
from app.domains.developers.service import DeveloperService

router = APIRouter(prefix="/developers", tags=["developers"])


@router.get("", response_model=DeveloperListResponse)
async def list_developers(
    session: DbSession,
    _user: CurrentUser,
    include_inactive: Annotated[bool, Query()] = False,
) -> DeveloperListResponse:
    """Return developer catalog metadata for dropdowns, cards, and chart legends."""
    service = DeveloperService(session)
    return await service.list_developers(include_inactive=include_inactive)


@router.get("/unmapped-authors", response_model=UnmappedAuthorListResponse)
async def list_unmapped_authors(
    session: DbSession,
    _admin: CurrentAdmin,
) -> UnmappedAuthorListResponse:
    """List distinct unmapped Git commit author emails pending identity assignment."""
    service = DeveloperService(session)
    return await service.list_unmapped_authors()


@router.post("", response_model=DeveloperResponse, status_code=status.HTTP_201_CREATED)
async def create_developer(
    payload: DeveloperCreateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> DeveloperResponse:
    """Create a developer and attach optional normalized email aliases."""
    service = DeveloperService(session)
    return await service.create_developer(payload)


@router.patch("/{developer_id}", response_model=DeveloperResponse)
async def update_developer(
    developer_id: uuid.UUID,
    payload: DeveloperUpdateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> DeveloperResponse:
    """Update developer metadata such as display name, role, colour, or active flag."""
    service = DeveloperService(session)
    return await service.update_developer(developer_id, payload)


@router.delete("/{developer_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_developer(
    developer_id: uuid.UUID,
    session: DbSession,
    _admin: CurrentAdmin,
    force: Annotated[bool, Query()] = False,
) -> Response:
    """Delete a developer and its email aliases; requires force=true if commits exist."""
    service = DeveloperService(session)
    await service.delete_developer(developer_id, force=force)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{developer_id}/avatar")
async def get_developer_avatar(
    developer_id: uuid.UUID,
    session: DbSession,
) -> Response:
    """Serve a developer's custom avatar image with safe caching and MIME headers."""
    service = DeveloperService(session)
    data, content_type, etag = await service.get_avatar(developer_id)
    return Response(
        content=data,
        media_type=content_type,
        headers={
            "Cache-Control": "public, max-age=86400",
            "ETag": etag,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


@router.put("/{developer_id}/avatar", response_model=DeveloperResponse)
async def upload_developer_avatar(
    developer_id: uuid.UUID,
    payload: DeveloperAvatarUploadRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> DeveloperResponse:
    """Upload or replace a developer's avatar image (max 200 KB; ideal 192x192 px)."""
    service = DeveloperService(session)
    return await service.upload_avatar(developer_id, payload)


@router.delete("/{developer_id}/avatar", response_model=DeveloperResponse)
async def remove_developer_avatar(
    developer_id: uuid.UUID,
    session: DbSession,
    _admin: CurrentAdmin,
) -> DeveloperResponse:
    """Remove a developer's custom avatar image so the UI reverts to initials."""
    service = DeveloperService(session)
    return await service.remove_avatar(developer_id)


@router.post("/{developer_id}/avatar/gitlab", response_model=DeveloperResponse)
async def import_developer_gitlab_avatar(
    developer_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    gitlab_factory: GitLabFactoryDep,
    _admin: CurrentAdmin,
) -> DeveloperResponse:
    """Import a developer's avatar image from an active GitLab integration (max 200 KB)."""
    service = DeveloperService(session)
    return await service.import_gitlab_avatar(
        developer_id,
        settings=settings,
        client_factory=gitlab_factory,
    )


@router.post(
    "/{developer_id}/identities",
    response_model=DeveloperIdentityResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_developer_identity(
    developer_id: uuid.UUID,
    payload: DeveloperIdentityCreateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> DeveloperIdentityResponse:
    """Attach an email alias to a developer and remap matching historical commits."""
    service = DeveloperService(session)
    return await service.add_identity(developer_id, payload)


@router.delete(
    "/{developer_id}/identities/{identity_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_developer_identity(
    developer_id: uuid.UUID,
    identity_id: uuid.UUID,
    session: DbSession,
    _admin: CurrentAdmin,
) -> Response:
    """Remove an email alias and clear attribution on commits for that email."""
    service = DeveloperService(session)
    await service.delete_identity(developer_id, identity_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
