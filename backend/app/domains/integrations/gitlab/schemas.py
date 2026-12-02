"""Typed data transfer models parsed from GitLab REST API v4 responses."""

from datetime import datetime

from pydantic import BaseModel, Field


class GitLabProjectData(BaseModel):
    """Normalized GitLab repository metadata."""

    gitlab_project_id: int
    name: str
    repository_path: str
    description: str | None = None
    web_url: str
    default_branch: str = "main"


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


class GitLabAuthTestResult(BaseModel):
    """Outcome of testing connectivity and token read access against GitLab."""

    ok: bool
    gitlab_version: str | None = None
    error: str | None = None
