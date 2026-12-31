"""Authentication and admin user-management business logic."""

import uuid
from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    UnauthorizedError,
    ValidationAppError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.db.base import utc_now
from app.domains.auth.models import User
from app.domains.auth.repository import UserRepository
from app.domains.auth.schemas import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    LoginResponse,
    UserAdminResponse,
    UserCreateRequest,
    UserListResponse,
    UserResponse,
    UserUpdateRequest,
)


class AuthService:
    """Coordinates credential verification and JWT issuance."""

    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._session = session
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

        user.last_login_at = utc_now()
        await self._session.commit()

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
        try:
            user_id = uuid.UUID(user_id_raw)
        except ValueError as exc:
            raise UnauthorizedError("Invalid user identifier in token") from exc

        user = await self._repo.get_by_id(user_id)
        if user is None or not user.is_active:
            raise UnauthorizedError("User account not found or inactive")
        return user

    async def change_password(
        self,
        user: User,
        payload: ChangePasswordRequest,
    ) -> ChangePasswordResponse:
        """Verify the current password and update the signed-in user's password hash.

        Raises:
            ValidationAppError: If the current password is wrong or unchanged.
        """
        if not verify_password(payload.current_password, user.password_hash):
            raise ValidationAppError(
                "Current password is incorrect.",
                code="invalid_current_password",
            )
        if payload.current_password == payload.new_password:
            raise ValidationAppError(
                "New password must be different from your current password.",
                code="password_unchanged",
            )

        user.password_hash = hash_password(payload.new_password)
        user.must_change_password = False
        await self._session.commit()
        return ChangePasswordResponse()


class UserAdminService:
    """Coordinates admin user CRUD with lockout and uniqueness protections."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = UserRepository(session)

    async def list_users(self, *, include_inactive: bool = True) -> UserListResponse:
        """List dashboard user accounts."""
        users = await self._repo.list_users(include_inactive=include_inactive)
        return UserListResponse(items=[UserAdminResponse.model_validate(u) for u in users])

    async def create_user(self, payload: UserCreateRequest) -> UserAdminResponse:
        """Create a new dashboard user account with Argon2 password hashing.

        Raises:
            ConflictError: If the email or username already belongs to another account.
        """
        normalized_email = str(payload.email).strip().casefold()
        normalized_username = payload.username.strip().casefold()

        if await self._repo.get_by_email(normalized_email) is not None:
            raise ConflictError(
                f"Email '{normalized_email}' is already in use",
                code="user_email_exists",
            )
        if await self._repo.get_by_username(normalized_username) is not None:
            raise ConflictError(
                f"Username '{normalized_username}' is already in use",
                code="user_username_exists",
            )

        user = await self._repo.create(
            email=normalized_email,
            username=normalized_username,
            display_name=payload.display_name,
            role=payload.role,
            password_hash=hash_password(payload.password),
            is_active=payload.is_active,
        )
        await self._session.commit()
        await self._session.refresh(user)
        return UserAdminResponse.model_validate(user)

    async def update_user(
        self,
        user_id: uuid.UUID,
        payload: UserUpdateRequest,
        *,
        acting_admin_id: uuid.UUID | None = None,
    ) -> UserAdminResponse:
        """Update user profile, role, active flag, or password safely.

        Raises:
            NotFoundError: If the target user does not exist.
            ConflictError: On duplicate email/username, self-lockout, or removing the last admin.
        """
        user = await self._repo.get_by_id(user_id)
        if user is None:
            raise NotFoundError("User account not found", code="user_not_found")

        next_role = payload.role if payload.role is not None else user.role
        next_active = payload.is_active if payload.is_active is not None else user.is_active

        if (
            acting_admin_id is not None
            and user.id == acting_admin_id
            and (not next_active or next_role != "admin")
        ):
            raise ConflictError(
                "You cannot demote or disable your own administrator account",
                code="cannot_modify_self_access",
            )

        removing_admin_access = (user.role == "admin" and user.is_active) and not (
            next_role == "admin" and next_active
        )
        if removing_admin_access:
            remaining_admins = await self._repo.count_active_admins(exclude_user_id=user.id)
            if remaining_admins == 0:
                raise ConflictError(
                    "At least one active administrator account must remain",
                    code="last_active_admin",
                )

        if payload.email is not None:
            normalized_email = str(payload.email).strip().casefold()
            existing_email = await self._repo.get_by_email(normalized_email)
            if existing_email is not None and existing_email.id != user.id:
                raise ConflictError(
                    f"Email '{normalized_email}' is already in use",
                    code="user_email_exists",
                )
            user.email = normalized_email

        if payload.username is not None:
            normalized_username = payload.username.strip().casefold()
            existing_username = await self._repo.get_by_username(normalized_username)
            if existing_username is not None and existing_username.id != user.id:
                raise ConflictError(
                    f"Username '{normalized_username}' is already in use",
                    code="user_username_exists",
                )
            user.username = normalized_username

        if payload.display_name is not None:
            user.display_name = payload.display_name

        user.role = next_role
        user.is_active = next_active

        if payload.password is not None:
            user.password_hash = hash_password(payload.password)
            if acting_admin_id is None or user.id != acting_admin_id:
                user.must_change_password = True
            else:
                user.must_change_password = False

        await self._session.commit()
        await self._session.refresh(user)
        return UserAdminResponse.model_validate(user)

    async def delete_user(
        self,
        user_id: uuid.UUID,
        *,
        acting_admin_id: uuid.UUID | None = None,
    ) -> None:
        """Delete a user account while preventing self-deletion or removing the last admin."""
        user = await self._repo.get_by_id(user_id)
        if user is None:
            raise NotFoundError("User account not found", code="user_not_found")

        if acting_admin_id is not None and user.id == acting_admin_id:
            raise ConflictError(
                "You cannot delete your own administrator account",
                code="cannot_delete_self",
            )

        if user.role == "admin" and user.is_active:
            remaining_admins = await self._repo.count_active_admins(exclude_user_id=user.id)
            if remaining_admins == 0:
                raise ConflictError(
                    "At least one active administrator account must remain",
                    code="last_active_admin",
                )

        await self._repo.delete(user)
        await self._session.commit()
