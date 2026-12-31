"""Authentication and current-user profile endpoints."""

from fastapi import APIRouter, Request, Response

from app.api.deps import AppSettings, AuthenticatedUser, DbSession
from app.core.exceptions import UnauthorizedError
from app.domains.auth.schemas import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    LoginResponse,
    LogoutResponse,
    UserResponse,
)
from app.domains.auth.service import AuthService
from app.domains.logs.service import SystemLogService, extract_client_ip, format_actor_label

router = APIRouter(tags=["auth"])


@router.post("/auth/login", response_model=LoginResponse)
async def login(
    request: Request,
    payload: LoginRequest,
    session: DbSession,
    settings: AppSettings,
) -> LoginResponse:
    """Authenticate with email or username and password to obtain a JWT bearer token."""
    service = AuthService(session, settings)
    log_service = SystemLogService(session, settings)
    client_ip = extract_client_ip(request)
    try:
        result = await service.authenticate(payload)
    except UnauthorizedError as exc:
        identifier = payload.email.strip()
        await log_service.record(
            level="WARNING",
            category="auth",
            event="auth.login.failed",
            message=f"Failed login attempt for '{identifier}'",
            actor_label=identifier or None,
            request_method="POST",
            request_path="/api/v1/auth/login",
            status_code=401,
            ip_address=client_ip,
            details={"error_code": exc.code},
            commit=True,
        )
        raise

    await log_service.record(
        level="INFO",
        category="auth",
        event="auth.login.succeeded",
        message=f"User {result.user.username} logged in",
        actor_user_id=result.user.id,
        actor_label=f"{result.user.username} ({result.user.email})",
        request_method="POST",
        request_path="/api/v1/auth/login",
        status_code=200,
        ip_address=client_ip,
        details={"role": result.user.role, "remember_me": payload.remember_me},
        commit=True,
    )
    return result


@router.post("/auth/logout", response_model=LogoutResponse)
async def logout(
    request: Request,
    response: Response,
    user: AuthenticatedUser,
    session: DbSession,
    settings: AppSettings,
) -> LogoutResponse:
    """Sign out the current session and clear any auth cookie."""
    response.delete_cookie("access_token")
    log_service = SystemLogService(session, settings)
    await log_service.record(
        level="INFO",
        category="auth",
        event="auth.logout",
        message=f"User {user.username} logged out",
        actor_user_id=user.id,
        actor_label=format_actor_label(user),
        request_method="POST",
        request_path="/api/v1/auth/logout",
        status_code=200,
        ip_address=extract_client_ip(request),
        commit=True,
    )
    return LogoutResponse()


@router.get("/me", response_model=UserResponse)
async def get_me(user: AuthenticatedUser) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(user)


@router.post("/me/password", response_model=ChangePasswordResponse)
async def change_my_password(
    request: Request,
    payload: ChangePasswordRequest,
    user: AuthenticatedUser,
    session: DbSession,
    settings: AppSettings,
) -> ChangePasswordResponse:
    """Allow the signed-in user to change their own password."""
    service = AuthService(session, settings)
    result = await service.change_password(user, payload)
    log_service = SystemLogService(session, settings)
    await log_service.record(
        level="INFO",
        category="auth",
        event="auth.password.changed",
        message=f"User {user.username} changed their password",
        actor_user_id=user.id,
        actor_label=format_actor_label(user),
        request_method="POST",
        request_path="/api/v1/me/password",
        status_code=200,
        ip_address=extract_client_ip(request),
        commit=True,
    )
    return result
