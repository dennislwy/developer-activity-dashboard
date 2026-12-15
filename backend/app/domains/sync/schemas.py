"""Pydantic schemas for repository sync status and sync run execution."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SyncRunCreateRequest(BaseModel):
    """Payload to enqueue manual or backfill sync runs for one or more projects."""

    project_ids: list[uuid.UUID] | None = Field(
        default=None,
        description="Target project IDs; omit to enqueue all active tracked projects",
    )
    window_from: datetime | None = None
    window_to: datetime | None = None
    trigger: Literal["manual", "backfill"] = "manual"


class SyncRunResponse(BaseModel):
    """Status and counters for a single sync run."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    status: str
    trigger: str
    claimed_by: str | None = None
    requested_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    window_from: datetime | None = None
    window_to: datetime | None = None
    commits_imported: int
    commits_updated: int
    commits_unmapped: int
    error_message: str | None = None
    attempt: int
    max_attempts: int


class SyncRunBatchResponse(BaseModel):
    """Collection of sync runs queued by a manual sync request."""

    runs: list[SyncRunResponse]


class ProjectSyncStatusItem(BaseModel):
    """Health summary for a tracked project's sync state."""

    project_id: uuid.UUID
    project_name: str
    repository_path: str
    last_success_at: datetime | None = None
    watermark_at: datetime | None = None
    latest_run_id: uuid.UUID | None = None
    latest_run_status: str | None = None
    latest_run_finished_at: datetime | None = None
    latest_error: str | None = None


class SyncStatusResponse(BaseModel):
    """Sync health overview across all active tracked projects."""

    items: list[ProjectSyncStatusItem]
