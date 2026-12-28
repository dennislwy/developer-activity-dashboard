"""Pydantic schemas for querying and returning system log records."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

LogLevel = Literal["INFO", "WARNING", "ERROR"]
LogCategory = Literal["auth", "users", "sync", "integrations", "system"]
LogSource = Literal["api", "worker"]


class SystemLogItem(BaseModel):
    """Single persisted system log entry."""

    id: uuid.UUID
    created_at: datetime
    level: LogLevel
    category: LogCategory
    event: str
    message: str
    actor_user_id: uuid.UUID | None = None
    actor_label: str | None = None
    source: LogSource
    request_method: str | None = None
    request_path: str | None = None
    status_code: int | None = None
    ip_address: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)


class SystemLogSummaryCounts(BaseModel):
    """Severity breakdown across the active non-level filters."""

    total: int
    info: int
    warning: int
    error: int


class SystemLogListResponse(BaseModel):
    """Paginated system log response with severity summary counts."""

    items: list[SystemLogItem]
    total: int
    page: int
    page_size: int
    total_pages: int
    counts: SystemLogSummaryCounts
