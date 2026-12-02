"""Pydantic request and response schemas for authentication."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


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


class LoginResponse(BaseModel):
    """Bearer token and user metadata returned after successful login."""

    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserResponse


class LogoutResponse(BaseModel):
    """Confirmation payload returned after sign-out."""

    status: str = "signed_out"
