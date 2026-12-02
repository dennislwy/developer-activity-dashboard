"""ORM models for per-project sync state and sync run execution history."""

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, Integer, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UTCDateTime, utc_now


class ProjectSyncState(Base):
    """Tracks the last successful sync watermark for each tracked project."""

    __tablename__ = "project_sync_state"

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        primary_key=True,
    )
    last_success_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    watermark_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime(),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )


class SyncRun(Base):
    """Audit and queue record for scheduled, manual, or backfill sync jobs."""

    __tablename__ = "sync_runs"
    __table_args__ = (
        Index("ix_sync_runs_project_requested_at", "project_id", "requested_at"),
        Index("ix_sync_runs_status_requested_at", "status", "requested_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(Text(), nullable=False, default="queued")
    trigger: Mapped[str] = mapped_column(Text(), nullable=False, default="manual")
    claimed_by: Mapped[str | None] = mapped_column(Text(), nullable=True)
    requested_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    window_from: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    window_to: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    commits_imported: Mapped[int] = mapped_column(Integer(), nullable=False, default=0)
    commits_updated: Mapped[int] = mapped_column(Integer(), nullable=False, default=0)
    commits_unmapped: Mapped[int] = mapped_column(Integer(), nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text(), nullable=True)
    attempt: Mapped[int] = mapped_column(Integer(), nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer(), nullable=False, default=3)
