"""Admin-only dashboard user account management endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import CurrentAdmin, DbSession
from app.domains.auth.schemas import (
    UserAdminResponse,
    UserCreateRequest,
    UserListResponse,
    UserUpdateRequest,
)
from app.domains.auth.service import UserAdminService

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=UserListResponse)
async def list_users(
    session: DbSession,
    _admin: CurrentAdmin,
    include_inactive: Annotated[bool, Query()] = True,
) -> UserListResponse:
    """List dashboard user accounts (admin only)."""
    service = UserAdminService(session)
    return await service.list_users(include_inactive=include_inactive)


@router.post("", response_model=UserAdminResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> UserAdminResponse:
    """Create a new dashboard user account (admin only)."""
    service = UserAdminService(session)
    return await service.create_user(payload)


@router.patch("/{user_id}", response_model=UserAdminResponse)
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    session: DbSession,
    admin: CurrentAdmin,
) -> UserAdminResponse:
    """Update user profile, role, active state, or password (admin only)."""
    service = UserAdminService(session)
    return await service.update_user(user_id, payload, acting_admin_id=admin.id)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: uuid.UUID,
    session: DbSession,
    admin: CurrentAdmin,
) -> Response:
    """Delete a dashboard user account (admin only)."""
    service = UserAdminService(session)
    await service.delete_user(user_id, acting_admin_id=admin.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
