"""Add must_change_password flag to users table.

Revision ID: 0007_user_must_change_password
Revises: 0006_group_file_exclusions
Create Date: 2026-12-16 04:35:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_user_must_change_password"
down_revision: str | None = "0006_group_file_exclusions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add must_change_password column defaulting to false for existing users."""
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column(
                "must_change_password",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    """Drop must_change_password column from users."""
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("must_change_password")
