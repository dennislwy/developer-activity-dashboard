"""Add developer avatar image binary storage columns.

Revision ID: 0003_developer_avatar_images
Revises: 0002_gitlab_groups_and_metadata
Create Date: 2026-12-09 17:45:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.base import UTCDateTime

revision: str = "0003_developer_avatar_images"
down_revision: str | None = "0002_gitlab_groups_and_metadata"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable avatar binary, MIME type, and timestamp columns to developers."""
    with op.batch_alter_table("developers") as batch_op:
        batch_op.add_column(sa.Column("avatar_data", sa.LargeBinary(), nullable=True))
        batch_op.add_column(sa.Column("avatar_content_type", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("avatar_updated_at", UTCDateTime(), nullable=True))


def downgrade() -> None:
    """Drop developer avatar image columns."""
    with op.batch_alter_table("developers") as batch_op:
        batch_op.drop_column("avatar_updated_at")
        batch_op.drop_column("avatar_content_type")
        batch_op.drop_column("avatar_data")
