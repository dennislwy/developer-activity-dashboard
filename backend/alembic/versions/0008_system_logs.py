"""Add system_logs table for admin-visible audit and error events.

Revision ID: 0008_system_logs
Revises: 0007_user_must_change_password
Create Date: 2026-12-28 15:25:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.base import UTCDateTime

revision: str = "0008_system_logs"
down_revision: str | None = "0007_user_must_change_password"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the system_logs table and query indexes."""
    op.create_table(
        "system_logs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("level", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("event", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column(
            "actor_user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("actor_label", sa.Text(), nullable=True),
        sa.Column("source", sa.Text(), nullable=False, server_default="api"),
        sa.Column("request_method", sa.Text(), nullable=True),
        sa.Column("request_path", sa.Text(), nullable=True),
        sa.Column("status_code", sa.Integer(), nullable=True),
        sa.Column("ip_address", sa.Text(), nullable=True),
        sa.Column("details_json", sa.Text(), nullable=True),
    )
    op.create_index("ix_system_logs_created_at", "system_logs", ["created_at"])
    op.create_index("ix_system_logs_level_created_at", "system_logs", ["level", "created_at"])
    op.create_index(
        "ix_system_logs_category_created_at",
        "system_logs",
        ["category", "created_at"],
    )
    op.create_index("ix_system_logs_source_created_at", "system_logs", ["source", "created_at"])


def downgrade() -> None:
    """Drop the system_logs table and its indexes."""
    op.drop_index("ix_system_logs_source_created_at", table_name="system_logs")
    op.drop_index("ix_system_logs_category_created_at", table_name="system_logs")
    op.drop_index("ix_system_logs_level_created_at", table_name="system_logs")
    op.drop_index("ix_system_logs_created_at", table_name="system_logs")
    op.drop_table("system_logs")
