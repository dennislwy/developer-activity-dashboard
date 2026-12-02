"""FastAPI authentication and role-based authorization dependencies."""

from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.domains.auth.models import User
from app.domains.auth.service import AuthService

_bearer_scheme = HTTPBearer(auto_error=False)


def extract_token(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None,
) -> str:
    """Extract a JWT bearer token from the Authorization header or auth cookie.

    Args:
        request: Incoming FastAPI request.
        credentials: Parsed HTTPBearer credentials if present.

    Returns:
        Raw JWT string.

    Raises:
        UnauthorizedError: When no token is supplied.
    """
    if credentials is not None and credentials.credentials:
        return credentials.credentials
    cookie_token = request.cookies.get("access_token")
    if cookie_token:
        return cookie_token
    raise UnauthorizedError("Missing authentication token")


async def resolve_current_user(
    request: Request,
    session: AsyncSession,
    settings: Settings,
    credentials: HTTPAuthorizationCredentials | None,
) -> User:
    """Decode request token and return the authenticated active User."""
    token = extract_token(request, credentials)
    claims = decode_access_token(token, settings)
    service = AuthService(session, settings)
    return await service.get_user(str(claims["sub"]))


def ensure_admin(user: User) -> User:
    """Ensure the authenticated user holds the admin role.

    Raises:
        ForbiddenError: If the user is not an administrator.
    """
    if user.role != "admin":
        raise ForbiddenError("Administrator privileges are required for this action")
    return user


BearerDependency = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)]
SettingsDependency = Annotated[Settings, Depends(get_settings)]
