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
            "projects",
            "commits",
            "commit_branches",
            "project_sync_state",
            "sync_runs",
        }
        assert expected.issubset(tables)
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
