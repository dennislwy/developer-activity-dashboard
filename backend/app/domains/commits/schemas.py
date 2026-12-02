"""Pydantic schemas for paginated commit listings and commit detail views."""

import uuid
from datetime import datetime

from pydantic import BaseModel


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
    branches: list[str]
    web_url: str


class CommitListResponse(BaseModel):
    """Paginated response wrapper for GET /api/v1/commits."""

    items: list[CommitListItem]
    page: int
    page_size: int
    total: int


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
    branches: list[str]
    web_url: str
