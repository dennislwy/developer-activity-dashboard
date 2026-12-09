"""Add gitlab_groups table and project group/status metadata columns.

Revision ID: 0002_gitlab_groups_and_metadata
Revises: 0001_initial_schema
Create Date: 2026-12-09 13:20:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.base import UTCDateTime

revision: str = "0002_gitlab_groups_and_metadata"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create gitlab_groups and extend projects with group and lifecycle status columns."""
    op.create_table(
        "gitlab_groups",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("connection_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("gitlab_group_id", sa.BigInteger(), nullable=False),
        sa.Column("parent_gitlab_group_id", sa.BigInteger(), nullable=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("path", sa.Text(), nullable=False),
        sa.Column("full_path", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("web_url", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["connection_id"],
            ["integration_connections.id"],
            name=op.f("fk_gitlab_groups_connection_id_integration_connections"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_gitlab_groups")),
        sa.UniqueConstraint(
            "connection_id",
            "gitlab_group_id",
            name="uq_gitlab_groups_connection_gitlab_group",
        ),
    )
    op.create_index(
        op.f("ix_gitlab_groups_connection_id"),
        "gitlab_groups",
        ["connection_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_gitlab_groups_parent_gitlab_group_id"),
        "gitlab_groups",
        ["parent_gitlab_group_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_gitlab_groups_full_path"),
        "gitlab_groups",
        ["full_path"],
        unique=False,
    )

    with op.batch_alter_table("projects") as batch_op:
        batch_op.add_column(sa.Column("gitlab_group_id", sa.BigInteger(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "archived",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.add_column(
            sa.Column(
                "marked_for_deletion",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.create_index(
            op.f("ix_projects_gitlab_group_id"),
            ["gitlab_group_id"],
            unique=False,
        )


def downgrade() -> None:
    """Drop project group/status metadata columns and gitlab_groups table."""
    with op.batch_alter_table("projects") as batch_op:
        batch_op.drop_index(op.f("ix_projects_gitlab_group_id"))
        batch_op.drop_column("marked_for_deletion")
        batch_op.drop_column("archived")
        batch_op.drop_column("gitlab_group_id")

    op.drop_index(op.f("ix_gitlab_groups_full_path"), table_name="gitlab_groups")
    op.drop_index(op.f("ix_gitlab_groups_parent_gitlab_group_id"), table_name="gitlab_groups")
    op.drop_index(op.f("ix_gitlab_groups_connection_id"), table_name="gitlab_groups")
    op.drop_table("gitlab_groups")
