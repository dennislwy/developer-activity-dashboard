"""ORM model for external provider connections such as GitLab instances."""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UTCDateTime


class IntegrationConnection(TimestampMixin, Base):
    """Configured external source-control integration connection."""

    __tablename__ = "integration_connections"
    __table_args__ = (
        UniqueConstraint("provider", "base_url", name="uq_integration_connections_provider_url"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    provider: Mapped[str] = mapped_column(Text(), nullable=False, default="gitlab")
    name: Mapped[str] = mapped_column(Text(), nullable=False)
    base_url: Mapped[str] = mapped_column(Text(), nullable=False)
    encrypted_credential: Mapped[str] = mapped_column(Text(), nullable=False)
    status: Mapped[str] = mapped_column(Text(), nullable=False, default="pending")
    is_active: Mapped[bool] = mapped_column(Boolean(), nullable=False, default=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text(), nullable=True)
