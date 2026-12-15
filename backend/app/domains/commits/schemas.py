"""Pydantic schemas for paginated commit listings and commit detail views."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class CommitListItem(BaseModel):
    """Summary commit entry returned by GET /api/v1/commits."""

    project_id: uuid.UUID
    developer_id: uuid.UUID | None = None
    sha: str
    short_sha: str
    title: str
    committed_at: datetime
    added: int
    removed: int
    total_lines: int
    excluded_lines: int = 0
    branches: list[str]
    web_url: str


class CommitListResponse(BaseModel):
    """Paginated response wrapper for GET /api/v1/commits."""

    items: list[CommitListItem]
    page: int
    page_size: int
    total: int


class CommitFileItem(BaseModel):
    """Per-file line count and exclusion status inside CommitDetailResponse."""

    file_path: str
    old_path: str | None = None
    added: int
    removed: int
    total_lines: int
    is_generated: bool = False
    is_excluded: bool = False
    too_large: bool = False


class CommitDetailResponse(BaseModel):
    """Full commit detail returned by GET /api/v1/projects/{project_id}/commits/{sha}."""

    project_id: uuid.UUID
    project_name: str
    repository_path: str
    developer_id: uuid.UUID | None = None
    developer_name: str | None = None
    sha: str
    short_sha: str
    title: str
    message: str
    author_name: str
    author_email: str
    authored_at: datetime
    committed_at: datetime
    parent_count: int
    added: int
    removed: int
    total_lines: int
    raw_added: int = 0
    raw_removed: int = 0
    raw_total_lines: int = 0
    excluded_added: int = 0
    excluded_removed: int = 0
    files_indexed: bool = False
    files: list[CommitFileItem] = Field(default_factory=list)
    branches: list[str]
    web_url: str


class FileExclusionSettingsResponse(BaseModel):
    """Global file-exclusion rules and commit file-indexing coverage."""

    patterns: list[str]
    default_patterns: list[str]
    exclude_gitlab_generated: bool
    indexed_commits: int
    total_commits: int
    updated_at: datetime | None = None


class FileExclusionSettingsUpdateRequest(BaseModel):
    """Admin payload to update global file-exclusion rules."""

    patterns: list[str] = Field(default_factory=list, max_length=300)
    exclude_gitlab_generated: bool = True
    recalculate: bool = True


class FileExclusionSettingsUpdateResponse(FileExclusionSettingsResponse):
    """Response after saving global file-exclusion rules and optionally recalculating commits."""

    recalculated_commits: int = 0
    updated_commits: int = 0


class FileExclusionRecalculateRequest(BaseModel):
    """Optional scope to recalculate effective line stats for one project or all projects."""

    project_id: uuid.UUID | None = None


class FileExclusionRecalculateResponse(BaseModel):
    """Counters returned after recalculating commit stats from stored commit_files."""

    recalculated_commits: int
    updated_commits: int
