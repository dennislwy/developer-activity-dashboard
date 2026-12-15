"""Add file exclusion override columns to gitlab_groups table.

Revision ID: 0006_group_file_exclusions
Revises: 0005_commit_files_and_ignore_rules
Create Date: 2026-12-12 06:55:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_group_file_exclusions"
down_revision: str | None = "0005_commit_files_and_ignore_rules"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add per-group file exclusion mode, patterns, and generated-file override columns."""
    with op.batch_alter_table("gitlab_groups") as batch_op:
        batch_op.add_column(
            sa.Column(
                "file_exclusion_mode",
                sa.Text(),
                nullable=False,
                server_default=sa.text("'inherit'"),
            )
        )
        batch_op.add_column(sa.Column("file_exclusion_patterns_json", sa.Text(), nullable=True))
        batch_op.add_column(
            sa.Column("exclude_gitlab_generated_override", sa.Boolean(), nullable=True)
        )


def downgrade() -> None:
    """Drop per-group file exclusion override columns from gitlab_groups."""
    with op.batch_alter_table("gitlab_groups") as batch_op:
        batch_op.drop_column("exclude_gitlab_generated_override")
        batch_op.drop_column("file_exclusion_patterns_json")
        batch_op.drop_column("file_exclusion_mode")
