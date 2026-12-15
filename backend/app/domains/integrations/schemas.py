"""Pydantic schemas for external provider catalog and GitLab connections."""

import uuid
from datetime import datetime
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator


def normalize_base_url(raw_url: str) -> str:
    """Validate and normalize an HTTP(S) base URL by removing trailing slashes."""
    cleaned = raw_url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Base URL must be a valid http:// or https:// URL")
    return cleaned


class ProviderCardResponse(BaseModel):
    """Provider catalog summary displayed on System -> Integrations."""

    provider: str
    name: str
    category: str
    description: str
    configured_count: int
    connected_count: int
    status: str


class ProviderListResponse(BaseModel):
    """Collection wrapper for supported integration providers."""

    items: list[ProviderCardResponse]


class GitLabConnectionResponse(BaseModel):
    """GitLab connection metadata returned by read endpoints (never includes token)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    provider: str
    name: str
    base_url: str
    status: str
    is_active: bool
    last_verified_at: datetime | None = None
    last_error: str | None = None
    has_credential: bool = True
    created_at: datetime
    updated_at: datetime


class GitLabConnectionListResponse(BaseModel):
    """Collection wrapper for configured GitLab connections."""

    items: list[GitLabConnectionResponse]


class GitLabConnectionCreateRequest(BaseModel):
    """Payload to create a GitLab instance connection with a write-only token."""

    name: str = Field(..., min_length=1, max_length=120)
    base_url: str = Field(..., min_length=1, max_length=300)
    access_token: str = Field(..., min_length=1, max_length=500)
    is_active: bool = True

    @field_validator("base_url")
    @classmethod
    def validate_base_url(cls, value: str) -> str:
        """Ensure base_url is a valid normalized HTTP(S) URL."""
        return normalize_base_url(value)


class GitLabConnectionUpdateRequest(BaseModel):
    """Payload to update GitLab metadata or optionally replace the stored token."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    base_url: str | None = Field(default=None, min_length=1, max_length=300)
    access_token: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None

    @field_validator("base_url")
    @classmethod
    def validate_base_url(cls, value: str | None) -> str | None:
        """Normalize base_url when supplied."""
        if value is None:
            return None
        return normalize_base_url(value)


class GitLabConnectionTestResponse(BaseModel):
    """Live connectivity check outcome for a GitLab connection."""

    connection_id: uuid.UUID
    ok: bool
    status: str
    gitlab_version: str | None = None
    checked_at: datetime
    error: str | None = None


class GitLabDiscoveredProject(BaseModel):
    """Repository returned by GitLab project discovery for admin selection."""

    gitlab_project_id: int
    gitlab_group_id: int | None = None
    name: str
    repository_path: str
    description: str | None = None
    web_url: str
    default_branch: str
    archived: bool = False
    marked_for_deletion: bool = False
    already_tracked: bool = False


class GitLabDiscoveredProjectListResponse(BaseModel):
    """Collection wrapper for discovered GitLab repositories."""

    items: list[GitLabDiscoveredProject]


class GitLabDiscoveredGroup(BaseModel):
    """Group or subgroup discovered from GitLab with local tracking count."""

    gitlab_group_id: int
    parent_gitlab_group_id: int | None = None
    name: str
    path: str
    full_path: str
    description: str | None = None
    web_url: str = ""
    tracked_project_count: int = 0


class GitLabDiscoveredGroupListResponse(BaseModel):
    """Collection wrapper for discovered GitLab groups."""

    items: list[GitLabDiscoveredGroup]


class GitLabTrackGroupRequest(BaseModel):
    """Options when bulk-tracking all repositories under a GitLab group."""

    include_subgroups: bool = True
    exclude_archived: bool = True
    exclude_marked_for_deletion: bool = True


class GitLabTrackGroupResponse(BaseModel):
    """Summary returned after bulk-tracking repositories in a GitLab group."""

    gitlab_group_id: int
    tracked_count: int
    already_tracked_count: int
    skipped_count: int
    created_project_ids: list[uuid.UUID]


class GitLabMetadataSyncResponse(BaseModel):
    """Summary returned after syncing GitLab groups and tracked project metadata."""

    connection_id: uuid.UUID
    groups_synced: int
    projects_updated: int
    projects_moved: int
