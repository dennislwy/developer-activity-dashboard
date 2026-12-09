"""Add last_login_at column to users table.

Revision ID: 0004_user_last_login_at
Revises: 0003_developer_avatar_images
Create Date: 2026-12-09 23:28:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.base import UTCDateTime

revision: str = "0004_user_last_login_at"
down_revision: str | None = "0003_developer_avatar_images"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable last_login_at timestamp column to users."""
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("last_login_at", UTCDateTime(), nullable=True))


def downgrade() -> None:
    """Drop last_login_at timestamp column from users."""
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("last_login_at")
