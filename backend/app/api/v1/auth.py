"""Authentication and current-user profile endpoints."""

from fastapi import APIRouter, Response

from app.api.deps import AppSettings, CurrentUser, DbSession
from app.domains.auth.schemas import LoginRequest, LoginResponse, LogoutResponse, UserResponse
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
async def logout(response: Response, _user: CurrentUser) -> LogoutResponse:
    """Sign out the current session and clear any auth cookie."""
    response.delete_cookie("access_token")
    return LogoutResponse()


@router.get("/me", response_model=UserResponse)
async def get_me(user: CurrentUser) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(user)
