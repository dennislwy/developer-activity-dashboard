"""ORM models for developers and Git author identity aliases."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, ForeignKey, LargeBinary, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UTCDateTime


class Developer(TimestampMixin, Base):
    """Internal developer entity displayed on reports and charts."""

    __tablename__ = "developers"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    display_name: Mapped[str] = mapped_column(Text(), nullable=False)
    role: Mapped[str] = mapped_column(Text(), nullable=False, default="Software Developer")
    color: Mapped[str] = mapped_column(Text(), nullable=False)
    avatar_color: Mapped[str | None] = mapped_column(Text(), nullable=True)
    avatar_data: Mapped[bytes | None] = mapped_column(LargeBinary(), nullable=True, deferred=True)
    avatar_content_type: Mapped[str | None] = mapped_column(Text(), nullable=True)
    avatar_updated_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=True)

    identities: Mapped[list["DeveloperIdentity"]] = relationship(
        back_populates="developer",
        cascade="all, delete-orphan",
    )


class DeveloperIdentity(TimestampMixin, Base):
    """Normalized Git author email or GitLab user mapping to a Developer."""

    __tablename__ = "developer_identities"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    developer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("developers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    email_normalized: Mapped[str] = mapped_column(Text(), nullable=False, unique=True)
    gitlab_user_id: Mapped[int | None] = mapped_column(BigInteger(), nullable=True)

    developer: Mapped[Developer] = relationship(back_populates="identities")
