"""Pydantic request and response schemas for authentication and user management."""

import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

_USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]+$")
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 16
_PASSWORD_POLICY_RE = re.compile(r"^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7E]{8,16}$")
PASSWORD_POLICY_ERROR = (
    "Password must be 8-16 characters and include at least one letter "
    "and one number (symbols allowed, no spaces)."
)


def _validate_password_policy(value: str) -> str:
    """Enforce 8-16 printable non-space characters with at least one letter and one number."""
    if _PASSWORD_POLICY_RE.match(value) is None:
        raise ValueError(PASSWORD_POLICY_ERROR)
    return value


class LoginRequest(BaseModel):
    """Credentials submitted to sign in to the dashboard."""

    email: str = Field(..., min_length=1, description="User email address or username")
    password: str = Field(..., min_length=1)
    remember_me: bool = False


class UserResponse(BaseModel):
    """Authenticated user profile returned by login and /me endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    username: str
    display_name: str
    role: str
    is_active: bool
    must_change_password: bool = False


class UserAdminResponse(UserResponse):
    """Full user account metadata returned by admin user-management endpoints."""

    last_login_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class UserListResponse(BaseModel):
    """Collection wrapper returned by GET /api/v1/users."""

    items: list[UserAdminResponse]


class UserCreateRequest(BaseModel):
    """Payload to create a dashboard user account."""

    email: EmailStr
    username: str = Field(..., min_length=2, max_length=64)
    display_name: str = Field(..., min_length=1, max_length=120)
    role: Literal["admin", "viewer"] = "viewer"
    password: str = Field(..., min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)
    is_active: bool = True

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        """Enforce the 8-16 character password policy."""
        return _validate_password_policy(value)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        """Ensure usernames contain only URL-safe identifier characters."""
        trimmed = value.strip()
        if not _USERNAME_RE.match(trimmed):
            raise ValueError("Username may only contain letters, digits, '.', '_', or '-'")
        return trimmed.casefold()

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        """Trim and require a non-empty display name."""
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Display name must not be blank")
        return trimmed


class UserUpdateRequest(BaseModel):
    """Partial update payload for an existing dashboard user account."""

    email: EmailStr | None = None
    username: str | None = Field(default=None, min_length=2, max_length=64)
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: Literal["admin", "viewer"] | None = None
    password: str | None = Field(
        default=None, min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH
    )
    is_active: bool | None = None

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str | None) -> str | None:
        """Enforce the 8-16 character password policy when resetting a password."""
        if value is None:
            return None
        return _validate_password_policy(value)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str | None) -> str | None:
        """Ensure optional username updates use valid identifier characters."""
        if value is None:
            return None
        trimmed = value.strip()
        if not _USERNAME_RE.match(trimmed):
            raise ValueError("Username may only contain letters, digits, '.', '_', or '-'")
        return trimmed.casefold()

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str | None) -> str | None:
        """Trim optional display name updates and reject blank strings."""
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Display name must not be blank")
        return trimmed


class LoginResponse(BaseModel):
    """Bearer token and user metadata returned after successful login."""

    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserResponse


class LogoutResponse(BaseModel):
    """Confirmation payload returned after sign-out."""

    status: str = "signed_out"


class ChangePasswordRequest(BaseModel):
    """Payload submitted by a signed-in user to change their own password."""

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        """Enforce the 8-16 character password policy on new passwords."""
        return _validate_password_policy(value)


class ChangePasswordResponse(BaseModel):
    """Confirmation payload returned after a successful self-service password change."""

    status: str = "password_updated"
