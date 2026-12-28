"""ORM model for persisted system audit and error logs."""

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, Integer, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UTCDateTime, utc_now


class SystemLog(Base):
    """Persisted audit, security, sync, and error event visible to administrators."""

    __tablename__ = "system_logs"
    __table_args__ = (
        Index("ix_system_logs_created_at", "created_at"),
        Index("ix_system_logs_level_created_at", "level", "created_at"),
        Index("ix_system_logs_category_created_at", "category", "created_at"),
        Index("ix_system_logs_source_created_at", "source", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    level: Mapped[str] = mapped_column(Text(), nullable=False)
    category: Mapped[str] = mapped_column(Text(), nullable=False)
    event: Mapped[str] = mapped_column(Text(), nullable=False)
    message: Mapped[str] = mapped_column(Text(), nullable=False)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    actor_label: Mapped[str | None] = mapped_column(Text(), nullable=True)
    source: Mapped[str] = mapped_column(Text(), nullable=False, default="api")
    request_method: Mapped[str | None] = mapped_column(Text(), nullable=True)
    request_path: Mapped[str | None] = mapped_column(Text(), nullable=True)
    status_code: Mapped[int | None] = mapped_column(Integer(), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(Text(), nullable=True)
    details_json: Mapped[str | None] = mapped_column(Text(), nullable=True)
