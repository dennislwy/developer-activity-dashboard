"""Tests verifying Alembic upgrade and downgrade portability."""

import asyncio
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.db.session import create_engine_from_url

_BACKEND_ROOT = Path(__file__).resolve().parent.parent


async def test_alembic_upgrade_and_downgrade_roundtrip(db_url: str) -> None:
    """Verify 0001_initial_schema upgrades cleanly, downgrades cleanly, and upgrades again."""
    alembic_cfg = Config(str(_BACKEND_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(_BACKEND_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    # Run Alembic in a worker thread because env.py invokes asyncio.run() for online migrations.
    await asyncio.to_thread(command.upgrade, alembic_cfg, "head")

    engine = create_engine_from_url(db_url)
    try:
        async with engine.connect() as conn:
            tables = await conn.run_sync(
                lambda sync_conn: set(inspect(sync_conn).get_table_names())
            )
        expected = {
            "users",
            "developers",
            "developer_identities",
            "integration_connections",
            "gitlab_groups",
            "projects",
            "commits",
            "commit_branches",
            "commit_files",
            "file_exclusion_config",
            "project_sync_state",
            "sync_runs",
            "system_logs",
        }
        assert expected.issubset(tables)
        async with engine.connect() as conn:
            project_cols = await conn.run_sync(
                lambda sync_conn: {
                    col["name"] for col in inspect(sync_conn).get_columns("projects")
                }
            )
            group_cols = await conn.run_sync(
                lambda sync_conn: {
                    col["name"] for col in inspect(sync_conn).get_columns("gitlab_groups")
                }
            )
            commit_cols = await conn.run_sync(
                lambda sync_conn: {col["name"] for col in inspect(sync_conn).get_columns("commits")}
            )
            developer_cols = await conn.run_sync(
                lambda sync_conn: {
                    col["name"] for col in inspect(sync_conn).get_columns("developers")
                }
            )
            user_cols = await conn.run_sync(
                lambda sync_conn: {col["name"] for col in inspect(sync_conn).get_columns("users")}
            )
            log_cols = await conn.run_sync(
                lambda sync_conn: {
                    col["name"] for col in inspect(sync_conn).get_columns("system_logs")
                }
            )
        assert {
            "gitlab_group_id",
            "archived",
            "marked_for_deletion",
            "file_exclusion_mode",
            "file_exclusion_patterns_json",
            "exclude_gitlab_generated_override",
        }.issubset(project_cols)
        assert {
            "file_exclusion_mode",
            "file_exclusion_patterns_json",
            "exclude_gitlab_generated_override",
        }.issubset(group_cols)
        assert {"raw_additions", "raw_deletions", "files_indexed"}.issubset(commit_cols)
        assert {"avatar_data", "avatar_content_type", "avatar_updated_at"}.issubset(developer_cols)
        assert {"last_login_at", "must_change_password"}.issubset(user_cols)
        assert {
            "level",
            "category",
            "event",
            "message",
            "source",
            "details_json",
        }.issubset(log_cols)
    finally:
        await engine.dispose()

    await asyncio.to_thread(command.downgrade, alembic_cfg, "base")

    engine = create_engine_from_url(db_url)
    try:
        async with engine.connect() as conn:
            tables_after = await conn.run_sync(
                lambda sync_conn: set(inspect(sync_conn).get_table_names())
            )
        assert not (expected & tables_after)
    finally:
        await engine.dispose()

    await asyncio.to_thread(command.upgrade, alembic_cfg, "head")
