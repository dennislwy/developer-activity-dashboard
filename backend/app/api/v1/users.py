"""Admin-only dashboard user account management endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api.deps import CurrentAdmin, DbSession
from app.domains.auth.schemas import (
    UserAdminResponse,
    UserCreateRequest,
    UserListResponse,
    UserUpdateRequest,
)
from app.domains.auth.service import UserAdminService
from app.domains.logs.service import SystemLogService, extract_client_ip, format_actor_label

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
    request: Request,
    payload: UserCreateRequest,
    session: DbSession,
    admin: CurrentAdmin,
) -> UserAdminResponse:
    """Create a new dashboard user account (admin only)."""
    service = UserAdminService(session)
    created = await service.create_user(payload)
    await SystemLogService(session).record(
        level="INFO",
        category="users",
        event="users.created",
        message=f"Created {created.role} user '{created.username}'",
        actor_user_id=admin.id,
        actor_label=format_actor_label(admin),
        request_method="POST",
        request_path="/api/v1/users",
        status_code=status.HTTP_201_CREATED,
        ip_address=extract_client_ip(request),
        details={
            "target_user_id": str(created.id),
            "username": created.username,
            "email": created.email,
            "role": created.role,
        },
        commit=True,
    )
    return created


@router.patch("/{user_id}", response_model=UserAdminResponse)
async def update_user(
    request: Request,
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    session: DbSession,
    admin: CurrentAdmin,
) -> UserAdminResponse:
    """Update user profile, role, active state, or password (admin only)."""
    service = UserAdminService(session)
    updated = await service.update_user(user_id, payload, acting_admin_id=admin.id)
    is_reset = payload.password is not None
    await SystemLogService(session).record(
        level="WARNING" if is_reset else "INFO",
        category="users",
        event="users.password_reset" if is_reset else "users.updated",
        message=(
            f"Reset password for user '{updated.username}'"
            if is_reset
            else f"Updated user '{updated.username}'"
        ),
        actor_user_id=admin.id,
        actor_label=format_actor_label(admin),
        request_method="PATCH",
        request_path=request.url.path,
        status_code=status.HTTP_200_OK,
        ip_address=extract_client_ip(request),
        details={
            "target_user_id": str(updated.id),
            "username": updated.username,
            "role": updated.role,
            "is_active": updated.is_active,
        },
        commit=True,
    )
    return updated


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    request: Request,
    user_id: uuid.UUID,
    session: DbSession,
    admin: CurrentAdmin,
) -> Response:
    """Delete a dashboard user account (admin only)."""
    service = UserAdminService(session)
    await service.delete_user(user_id, acting_admin_id=admin.id)
    await SystemLogService(session).record(
        level="WARNING",
        category="users",
        event="users.deleted",
        message=f"Deleted user account '{user_id}'",
        actor_user_id=admin.id,
        actor_label=format_actor_label(admin),
        request_method="DELETE",
        request_path=request.url.path,
        status_code=status.HTTP_204_NO_CONTENT,
        ip_address=extract_client_ip(request),
        details={"target_user_id": str(user_id)},
        commit=True,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
