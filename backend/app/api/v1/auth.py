"""Authentication and current-user profile endpoints."""

from fastapi import APIRouter, Response

from app.api.deps import AppSettings, AuthenticatedUser, DbSession
from app.domains.auth.schemas import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    LoginResponse,
    LogoutResponse,
    UserResponse,
)
from app.domains.auth.service import AuthService

router = APIRouter(tags=["auth"])


@router.post("/auth/login", response_model=LoginResponse)
async def login(
    payload: LoginRequest,
    session: DbSession,
    settings: AppSettings,
) -> LoginResponse:
    """Authenticate with email or username and password to obtain a JWT bearer token."""
    service = AuthService(session, settings)
    return await service.authenticate(payload)


@router.post("/auth/logout", response_model=LogoutResponse)
async def logout(response: Response, _user: AuthenticatedUser) -> LogoutResponse:
    """Sign out the current session and clear any auth cookie."""
    response.delete_cookie("access_token")
    return LogoutResponse()


@router.get("/me", response_model=UserResponse)
async def get_me(user: AuthenticatedUser) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(user)


@router.post("/me/password", response_model=ChangePasswordResponse)
async def change_my_password(
    payload: ChangePasswordRequest,
    user: AuthenticatedUser,
    session: DbSession,
    settings: AppSettings,
) -> ChangePasswordResponse:
    """Allow the signed-in user to change their own password."""
    service = AuthService(session, settings)
    return await service.change_password(user, payload)
