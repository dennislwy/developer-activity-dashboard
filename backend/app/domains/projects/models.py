"""ORM models for GitLab groups and tracked dashboard projects."""

import uuid

from sqlalchemy import BigInteger, Boolean, ForeignKey, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin
from app.domains.commits.file_exclusions import parse_patterns_json


class GitLabGroup(TimestampMixin, Base):
    """Cached GitLab group or subgroup synced from an integration connection."""

    __tablename__ = "gitlab_groups"
    __table_args__ = (
        UniqueConstraint(
            "connection_id",
            "gitlab_group_id",
            name="uq_gitlab_groups_connection_gitlab_group",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    connection_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("integration_connections.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    gitlab_group_id: Mapped[int] = mapped_column(BigInteger(), nullable=False)
    parent_gitlab_group_id: Mapped[int | None] = mapped_column(
        BigInteger(), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(Text(), nullable=False)
    path: Mapped[str] = mapped_column(Text(), nullable=False)
    full_path: Mapped[str] = mapped_column(Text(), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text(), nullable=True)
    web_url: Mapped[str] = mapped_column(Text(), nullable=False, default="")
    file_exclusion_mode: Mapped[str] = mapped_column(Text(), nullable=False, default="inherit")
    file_exclusion_patterns_json: Mapped[str | None] = mapped_column(Text(), nullable=True)
    exclude_gitlab_generated_override: Mapped[bool | None] = mapped_column(Boolean(), nullable=True)

    @property
    def file_exclusion_patterns(self) -> list[str]:
        """Return parsed group-specific file-exclusion glob patterns."""
        return parse_patterns_json(self.file_exclusion_patterns_json)


class Project(TimestampMixin, Base):
    """Dashboard project linked one-to-one with a tracked GitLab repository."""

    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint(
            "connection_id",
            "gitlab_project_id",
            name="uq_projects_connection_gitlab_project",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    connection_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("integration_connections.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    gitlab_project_id: Mapped[int] = mapped_column(BigInteger(), nullable=False)
    gitlab_group_id: Mapped[int | None] = mapped_column(BigInteger(), nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text(), nullable=False)
    repository_path: Mapped[str] = mapped_column(Text(), nullable=False)
    description: Mapped[str | None] = mapped_column(Text(), nullable=True)
    web_url: Mapped[str] = mapped_column(Text(), nullable=False)
    default_branch: Mapped[str] = mapped_column(Text(), nullable=False, default="main")
    color: Mapped[str] = mapped_column(Text(), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=True)
    archived: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=False)
    marked_for_deletion: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=False)
    file_exclusion_mode: Mapped[str] = mapped_column(Text(), nullable=False, default="inherit")
    file_exclusion_patterns_json: Mapped[str | None] = mapped_column(Text(), nullable=True)
    exclude_gitlab_generated_override: Mapped[bool | None] = mapped_column(Boolean(), nullable=True)

    @property
    def file_exclusion_patterns(self) -> list[str]:
        """Return parsed project-specific file-exclusion glob patterns."""
        return parse_patterns_json(self.file_exclusion_patterns_json)
