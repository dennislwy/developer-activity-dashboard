"""Add commit_files table, file_exclusion_config table, and project override columns.

Revision ID: 0005_commit_files_and_ignore_rules
Revises: 0004_user_last_login_at
Create Date: 2026-12-10 10:50:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.base import UTCDateTime

revision: str = "0005_commit_files_and_ignore_rules"
down_revision: str | None = "0004_user_last_login_at"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create per-file commit stats, global file exclusion config, and project override fields."""
    with op.batch_alter_table("commits") as batch_op:
        batch_op.add_column(
            sa.Column(
                "raw_additions",
                sa.BigInteger(),
                nullable=False,
                server_default=sa.text("0"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "raw_deletions",
                sa.BigInteger(),
                nullable=False,
                server_default=sa.text("0"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "files_indexed",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.create_check_constraint(
            "ck_commits_raw_additions_non_negative", "raw_additions >= 0"
        )
        batch_op.create_check_constraint(
            "ck_commits_raw_deletions_non_negative", "raw_deletions >= 0"
        )

    op.execute(sa.text("UPDATE commits SET raw_additions = additions, raw_deletions = deletions"))

    with op.batch_alter_table("projects") as batch_op:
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

    op.create_table(
        "commit_files",
        sa.Column("commit_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("file_path", sa.Text(), nullable=False),
        sa.Column("old_path", sa.Text(), nullable=True),
        sa.Column(
            "additions",
            sa.BigInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "deletions",
            sa.BigInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "is_generated",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "is_excluded",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "too_large",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.CheckConstraint("additions >= 0", name="ck_commit_files_additions_non_negative"),
        sa.CheckConstraint("deletions >= 0", name="ck_commit_files_deletions_non_negative"),
        sa.ForeignKeyConstraint(
            ["commit_id"],
            ["commits.id"],
            name="fk_commit_files_commit_id_commits",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("commit_id", "file_path", name="pk_commit_files"),
    )

    op.create_table(
        "file_exclusion_config",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("patterns_json", sa.Text(), nullable=False),
        sa.Column(
            "exclude_gitlab_generated",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_file_exclusion_config"),
    )


def downgrade() -> None:
    """Drop per-file commit stats, global file exclusion config, and project override fields."""
    op.drop_table("file_exclusion_config")
    op.drop_table("commit_files")

    with op.batch_alter_table("projects") as batch_op:
        batch_op.drop_column("exclude_gitlab_generated_override")
        batch_op.drop_column("file_exclusion_patterns_json")
        batch_op.drop_column("file_exclusion_mode")

    with op.batch_alter_table("commits") as batch_op:
        batch_op.drop_constraint("ck_commits_raw_deletions_non_negative", type_="check")
        batch_op.drop_constraint("ck_commits_raw_additions_non_negative", type_="check")
        batch_op.drop_column("files_indexed")
        batch_op.drop_column("raw_deletions")
        batch_op.drop_column("raw_additions")
