"""Typed data transfer models parsed from GitLab REST API v4 responses."""

from datetime import datetime

from pydantic import BaseModel, Field


class GitLabGroupData(BaseModel):
    """Normalized GitLab group or subgroup metadata."""

    gitlab_group_id: int
    parent_gitlab_group_id: int | None = None
    name: str
    path: str
    full_path: str
    description: str | None = None
    web_url: str = ""


class GitLabProjectData(BaseModel):
    """Normalized GitLab repository metadata."""

    gitlab_project_id: int
    gitlab_group_id: int | None = None
    namespace_full_path: str | None = None
    name: str
    repository_path: str
    description: str | None = None
    web_url: str
    default_branch: str = "main"
    archived: bool = False
    marked_for_deletion: bool = False


class GitLabCommitData(BaseModel):
    """Normalized GitLab commit record with verified line statistics."""

    sha: str
    author_name: str
    author_email: str
    authored_at: datetime
    committed_at: datetime
    title: str
    message: str
    parent_count: int = Field(ge=0)
    additions: int = Field(ge=0)
    deletions: int = Field(ge=0)
    web_url: str
    branches: list[str] = Field(default_factory=list)


class GitLabCommitDiffFile(BaseModel):
    """Normalized per-file diff statistics parsed from GitLab's commit diff endpoint."""

    file_path: str
    old_path: str | None = None
    additions: int = Field(ge=0, default=0)
    deletions: int = Field(ge=0, default=0)
    is_generated: bool = False
    too_large: bool = False


class GitLabAuthTestResult(BaseModel):
    """Outcome of testing connectivity and token read access against GitLab."""

    ok: bool
    gitlab_version: str | None = None
    error: str | None = None
