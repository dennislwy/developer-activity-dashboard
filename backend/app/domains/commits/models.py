"""ORM models for ingested Git commits and observed branch memberships."""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UTCDateTime


class Commit(TimestampMixin, Base):
    """Ingested Git commit deduplicated by (project_id, sha)."""

    __tablename__ = "commits"
    __table_args__ = (
        UniqueConstraint("project_id", "sha", name="uq_commits_project_sha"),
        CheckConstraint("additions >= 0", name="additions_non_negative"),
        CheckConstraint("deletions >= 0", name="deletions_non_negative"),
        CheckConstraint("raw_additions >= 0", name="raw_additions_non_negative"),
        CheckConstraint("raw_deletions >= 0", name="raw_deletions_non_negative"),
        CheckConstraint("parent_count >= 0", name="parent_count_non_negative"),
        Index("ix_commits_committed_at_desc", "committed_at"),
        Index("ix_commits_project_committed_at", "project_id", "committed_at"),
        Index("ix_commits_developer_committed_at", "developer_id", "committed_at"),
        Index("ix_commits_report_date", "report_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
    )
    sha: Mapped[str] = mapped_column(Text(), nullable=False)
    author_name: Mapped[str] = mapped_column(Text(), nullable=False)
    author_email: Mapped[str] = mapped_column(Text(), nullable=False)
    developer_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("developers.id", ondelete="SET NULL"),
        nullable=True,
    )
    authored_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    committed_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    report_date: Mapped[date] = mapped_column(Date(), nullable=False)
    title: Mapped[str] = mapped_column(Text(), nullable=False)
    message: Mapped[str] = mapped_column(Text(), nullable=False)
    parent_count: Mapped[int] = mapped_column(Integer(), nullable=False, default=1)
    additions: Mapped[int] = mapped_column(BigInteger(), nullable=False, default=0)
    deletions: Mapped[int] = mapped_column(BigInteger(), nullable=False, default=0)
    raw_additions: Mapped[int] = mapped_column(BigInteger(), nullable=False, default=0)
    raw_deletions: Mapped[int] = mapped_column(BigInteger(), nullable=False, default=0)
    files_indexed: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=False)
    # Prevents commits whose GitLab stats failed to load from silently counting as zero lines.
    stats_complete: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=True)
    web_url: Mapped[str] = mapped_column(Text(), nullable=False)

    branches: Mapped[list["CommitBranch"]] = relationship(
        back_populates="commit",
        cascade="all, delete-orphan",
    )
    files: Mapped[list["CommitFile"]] = relationship(
        back_populates="commit",
        cascade="all, delete-orphan",
    )


class CommitFile(Base):
    """Per-file line statistics for an ingested commit (without storing raw diff text)."""

    __tablename__ = "commit_files"
    __table_args__ = (
        CheckConstraint("additions >= 0", name="commit_files_additions_non_negative"),
        CheckConstraint("deletions >= 0", name="commit_files_deletions_non_negative"),
    )

    commit_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("commits.id", ondelete="CASCADE"),
        primary_key=True,
    )
    file_path: Mapped[str] = mapped_column(Text(), primary_key=True)
    old_path: Mapped[str | None] = mapped_column(Text(), nullable=True)
    additions: Mapped[int] = mapped_column(BigInteger(), nullable=False, default=0)
    deletions: Mapped[int] = mapped_column(BigInteger(), nullable=False, default=0)
    is_generated: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=False)
    is_excluded: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=False)
    too_large: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=False)

    commit: Mapped[Commit] = relationship(back_populates="files")


class FileExclusionConfig(Base):
    """Singleton global configuration storing default/editable file-exclusion glob patterns."""

    __tablename__ = "file_exclusion_config"

    id: Mapped[str] = mapped_column(Text(), primary_key=True, default="global")
    patterns_json: Mapped[str] = mapped_column(Text(), nullable=False)
    exclude_gitlab_generated: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)


class CommitBranch(Base):
    """Observed branch membership for an ingested commit."""

    __tablename__ = "commit_branches"
    __table_args__ = (Index("ix_commit_branches_branch_name", "branch_name"),)

    commit_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("commits.id", ondelete="CASCADE"),
        primary_key=True,
    )
    branch_name: Mapped[str] = mapped_column(Text(), primary_key=True)
    observed_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)

    commit: Mapped[Commit] = relationship(back_populates="branches")
