"""Create initial portable schema for SQLite and PostgreSQL.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-02 14:35:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create all initial application tables and indexes."""
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("username", sa.Text(), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.UniqueConstraint("username", name="uq_users_username"),
    )

    op.create_table(
        "developers",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("color", sa.Text(), nullable=False),
        sa.Column("avatar_color", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_developers"),
    )

    op.create_table(
        "developer_identities",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("developer_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("email_normalized", sa.Text(), nullable=False),
        sa.Column("gitlab_user_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["developer_id"],
            ["developers.id"],
            name="fk_developer_identities_developer_id_developers",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_developer_identities"),
        sa.UniqueConstraint("email_normalized", name="uq_developer_identities_email_normalized"),
    )
    op.create_index(
        "ix_developer_identities_developer_id",
        "developer_identities",
        ["developer_id"],
        unique=False,
    )

    op.create_table(
        "integration_connections",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("base_url", sa.Text(), nullable=False),
        sa.Column("encrypted_credential", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_integration_connections"),
        sa.UniqueConstraint(
            "provider",
            "base_url",
            name="uq_integration_connections_provider_url",
        ),
    )

    op.create_table(
        "projects",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("connection_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("gitlab_project_id", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("repository_path", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("web_url", sa.Text(), nullable=False),
        sa.Column("default_branch", sa.Text(), nullable=False),
        sa.Column("color", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["connection_id"],
            ["integration_connections.id"],
            name="fk_projects_connection_id_integration_connections",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_projects"),
        sa.UniqueConstraint(
            "connection_id",
            "gitlab_project_id",
            name="uq_projects_connection_gitlab_project",
        ),
    )
    op.create_index("ix_projects_connection_id", "projects", ["connection_id"], unique=False)

    op.create_table(
        "commits",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("project_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sha", sa.Text(), nullable=False),
        sa.Column("author_name", sa.Text(), nullable=False),
        sa.Column("author_email", sa.Text(), nullable=False),
        sa.Column("developer_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("authored_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("committed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("report_date", sa.Date(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("parent_count", sa.Integer(), nullable=False),
        sa.Column("additions", sa.BigInteger(), nullable=False),
        sa.Column("deletions", sa.BigInteger(), nullable=False),
        sa.Column("stats_complete", sa.Boolean(), nullable=False),
        sa.Column("web_url", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("additions >= 0", name="ck_commits_additions_non_negative"),
        sa.CheckConstraint("deletions >= 0", name="ck_commits_deletions_non_negative"),
        sa.CheckConstraint("parent_count >= 0", name="ck_commits_parent_count_non_negative"),
        sa.ForeignKeyConstraint(
            ["developer_id"],
            ["developers.id"],
            name="fk_commits_developer_id_developers",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name="fk_commits_project_id_projects",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_commits"),
        sa.UniqueConstraint("project_id", "sha", name="uq_commits_project_sha"),
    )
    op.create_index("ix_commits_committed_at_desc", "commits", ["committed_at"], unique=False)
    op.create_index(
        "ix_commits_project_committed_at",
        "commits",
        ["project_id", "committed_at"],
        unique=False,
    )
    op.create_index(
        "ix_commits_developer_committed_at",
        "commits",
        ["developer_id", "committed_at"],
        unique=False,
    )
    op.create_index("ix_commits_report_date", "commits", ["report_date"], unique=False)

    op.create_table(
        "commit_branches",
        sa.Column("commit_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("branch_name", sa.Text(), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["commit_id"],
            ["commits.id"],
            name="fk_commit_branches_commit_id_commits",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("commit_id", "branch_name", name="pk_commit_branches"),
    )
    op.create_index(
        "ix_commit_branches_branch_name",
        "commit_branches",
        ["branch_name"],
        unique=False,
    )

    op.create_table(
        "project_sync_state",
        sa.Column("project_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("last_success_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("watermark_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name="fk_project_sync_state_project_id_projects",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("project_id", name="pk_project_sync_state"),
    )

    op.create_table(
        "sync_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("project_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("trigger", sa.Text(), nullable=False),
        sa.Column("claimed_by", sa.Text(), nullable=True),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("window_from", sa.DateTime(timezone=True), nullable=True),
        sa.Column("window_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("commits_imported", sa.Integer(), nullable=False),
        sa.Column("commits_updated", sa.Integer(), nullable=False),
        sa.Column("commits_unmapped", sa.Integer(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("attempt", sa.Integer(), nullable=False),
        sa.Column("max_attempts", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name="fk_sync_runs_project_id_projects",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_sync_runs"),
    )
    op.create_index(
        "ix_sync_runs_project_requested_at",
        "sync_runs",
        ["project_id", "requested_at"],
        unique=False,
    )
    op.create_index(
        "ix_sync_runs_status_requested_at",
        "sync_runs",
        ["status", "requested_at"],
        unique=False,
    )


def downgrade() -> None:
    """Drop all initial tables in reverse dependency order."""
    op.drop_index("ix_sync_runs_status_requested_at", table_name="sync_runs")
    op.drop_index("ix_sync_runs_project_requested_at", table_name="sync_runs")
    op.drop_table("sync_runs")
    op.drop_table("project_sync_state")
    op.drop_index("ix_commit_branches_branch_name", table_name="commit_branches")
    op.drop_table("commit_branches")
    op.drop_index("ix_commits_report_date", table_name="commits")
    op.drop_index("ix_commits_developer_committed_at", table_name="commits")
    op.drop_index("ix_commits_project_committed_at", table_name="commits")
    op.drop_index("ix_commits_committed_at_desc", table_name="commits")
    op.drop_table("commits")
    op.drop_index("ix_projects_connection_id", table_name="projects")
    op.drop_table("projects")
    op.drop_table("integration_connections")
    op.drop_index("ix_developer_identities_developer_id", table_name="developer_identities")
    op.drop_table("developer_identities")
    op.drop_table("developers")
    op.drop_table("users")
