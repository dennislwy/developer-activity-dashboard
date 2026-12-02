"""ORM model for tracked dashboard projects mapped to GitLab repositories."""

import uuid

from sqlalchemy import BigInteger, Boolean, ForeignKey, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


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
    name: Mapped[str] = mapped_column(Text(), nullable=False)
    repository_path: Mapped[str] = mapped_column(Text(), nullable=False)
    description: Mapped[str | None] = mapped_column(Text(), nullable=True)
    web_url: Mapped[str] = mapped_column(Text(), nullable=False)
    default_branch: Mapped[str] = mapped_column(Text(), nullable=False, default="main")
    color: Mapped[str] = mapped_column(Text(), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=True)
