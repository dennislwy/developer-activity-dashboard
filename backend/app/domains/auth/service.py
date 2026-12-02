"""Authentication business logic for login and user lookup."""

from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import UnauthorizedError
from app.core.security import create_access_token, verify_password
from app.domains.auth.models import User
from app.domains.auth.repository import UserRepository
from app.domains.auth.schemas import LoginRequest, LoginResponse, UserResponse


class AuthService:
    """Coordinates credential verification and JWT issuance."""

    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._repo = UserRepository(session)
        self._settings = settings

    async def authenticate(self, payload: LoginRequest) -> LoginResponse:
        """Validate credentials and issue a signed JWT access token.

        Args:
            payload: Login form payload with email/username and password.

        Returns:
            Signed access token and user profile.

        Raises:
            UnauthorizedError: If credentials are invalid or account is disabled.
        """
        user = await self._repo.get_by_email_or_username(payload.email)
        if user is None or not verify_password(payload.password, user.password_hash):
            raise UnauthorizedError("Invalid email or password", code="invalid_credentials")
        if not user.is_active:
            raise UnauthorizedError("User account is disabled", code="account_disabled")

        expires_delta = (
            timedelta(days=7)
            if payload.remember_me
            else timedelta(minutes=self._settings.jwt_access_token_expire_minutes)
        )
        token, expires_at = create_access_token(
            subject=str(user.id),
            role=user.role,
            settings=self._settings,
            expires_delta=expires_delta,
        )
        return LoginResponse(
            access_token=token,
            expires_at=expires_at,
            user=UserResponse.model_validate(user),
        )

    async def get_user(self, user_id_raw: str) -> User:
        """Resolve an active user from a JWT subject claim."""
        import uuid

        try:
            user_id = uuid.UUID(user_id_raw)
        except ValueError as exc:
            raise UnauthorizedError("Invalid user identifier in token") from exc

        user = await self._repo.get_by_id(user_id)
        if user is None or not user.is_active:
            raise UnauthorizedError("User account not found or inactive")
        return user
