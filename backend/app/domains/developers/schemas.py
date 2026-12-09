"""Pydantic schemas for developers, identity aliases, and unmapped authors."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class DeveloperIdentityResponse(BaseModel):
    """Email or GitLab identity mapped to an internal developer."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    developer_id: uuid.UUID
    email_normalized: str
    gitlab_user_id: int | None = None
    created_at: datetime


class DeveloperResponse(BaseModel):
    """Developer catalog entry returned to dashboard dropdowns, cards, and legends."""

    id: uuid.UUID
    display_name: str
    initials: str
    role: str
    color: str
    avatar_color: str | None = None
    avatar_url: str | None = None
    is_active: bool
    identities: list[DeveloperIdentityResponse] = Field(default_factory=list)


class DeveloperListResponse(BaseModel):
    """Collection wrapper for developer catalog responses."""

    items: list[DeveloperResponse]


class DeveloperCreateRequest(BaseModel):
    """Payload to create a new tracked developer and optional initial emails."""

    display_name: str = Field(..., min_length=1, max_length=120)
    role: str = Field(default="Software Developer", min_length=1, max_length=120)
    color: str = Field(..., pattern=r"^#[0-9a-fA-F]{6}$")
    avatar_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    is_active: bool = True
    emails: list[str] = Field(default_factory=list)


class DeveloperUpdateRequest(BaseModel):
    """Partial update payload for developer metadata."""

    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: str | None = Field(default=None, min_length=1, max_length=120)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    avatar_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    is_active: bool | None = None


class DeveloperAvatarUploadRequest(BaseModel):
    """Payload to upload or replace a developer's avatar image as a base64 data URI."""

    image_data: str = Field(..., min_length=1, max_length=350_000)


class DeveloperIdentityCreateRequest(BaseModel):
    """Payload to attach a Git author email alias to a developer."""

    email: str = Field(..., min_length=3, max_length=320)
    gitlab_user_id: int | None = None


class UnmappedAuthorItem(BaseModel):
    """Observed unmapped Git commit author pending admin identity mapping."""

    author_email: str
    author_name: str
    commit_count: int
    last_committed_at: datetime


class UnmappedAuthorListResponse(BaseModel):
    """Collection wrapper for unmapped Git authors."""

    items: list[UnmappedAuthorItem]
