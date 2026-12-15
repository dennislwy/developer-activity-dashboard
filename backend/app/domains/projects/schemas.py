"""Pydantic schemas for tracked dashboard projects."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.domains.commits.file_exclusions import FileExclusionMode


class ProjectGroupResponse(BaseModel):
    """Synced GitLab group or subgroup metadata returned to dashboard views."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    connection_id: uuid.UUID
    gitlab_group_id: int
    parent_gitlab_group_id: int | None = None
    name: str
    path: str
    full_path: str
    description: str | None = None
    web_url: str = ""
    file_exclusion_mode: FileExclusionMode = "inherit"
    file_exclusion_patterns: list[str] = Field(default_factory=list)
    exclude_gitlab_generated_override: bool | None = None


class ProjectGroupUpdateRequest(BaseModel):
    """Admin payload to update per-group file exclusion rules."""

    file_exclusion_mode: FileExclusionMode | None = None
    file_exclusion_patterns: list[str] | None = Field(default=None, max_length=300)
    exclude_gitlab_generated_override: bool | None = None


class ProjectGroupUpdateResponse(ProjectGroupResponse):
    """Updated project group response including local recalculation counters."""

    affected_projects: int = 0
    recalculated_commits: int = 0
    updated_commits: int = 0


class ProjectGroupListResponse(BaseModel):
    """Collection wrapper for synced GitLab groups."""

    items: list[ProjectGroupResponse]


class ProjectResponse(BaseModel):
    """Tracked project metadata returned to dashboard filters, tables, and legends."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    connection_id: uuid.UUID
    gitlab_project_id: int
    gitlab_group_id: int | None = None
    name: str
    repository_path: str
    description: str | None = None
    web_url: str
    default_branch: str
    color: str
    is_active: bool
    archived: bool = False
    marked_for_deletion: bool = False
    file_exclusion_mode: FileExclusionMode = "inherit"
    file_exclusion_patterns: list[str] = Field(default_factory=list)
    exclude_gitlab_generated_override: bool | None = None
    created_at: datetime
    updated_at: datetime


class ProjectListResponse(BaseModel):
    """Collection wrapper for project catalog responses."""

    items: list[ProjectResponse]


class ProjectCreateRequest(BaseModel):
    """Payload to register a GitLab repository as a tracked dashboard project."""

    connection_id: uuid.UUID
    gitlab_project_id: int = Field(..., gt=0)
    gitlab_group_id: int | None = Field(default=None, gt=0)
    name: str = Field(..., min_length=1, max_length=150)
    repository_path: str = Field(..., min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=500)
    web_url: str = Field(..., min_length=1, max_length=500)
    default_branch: str = Field(default="main", min_length=1, max_length=120)
    color: str = Field(..., pattern=r"^#[0-9a-fA-F]{6}$")
    is_active: bool = True
    archived: bool = False
    marked_for_deletion: bool = False


class ProjectUpdateRequest(BaseModel):
    """Partial update payload for tracked project settings."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=500)
    default_branch: str | None = Field(default=None, min_length=1, max_length=120)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    is_active: bool | None = None
    file_exclusion_mode: FileExclusionMode | None = None
    file_exclusion_patterns: list[str] | None = Field(default=None, max_length=300)
    exclude_gitlab_generated_override: bool | None = None
