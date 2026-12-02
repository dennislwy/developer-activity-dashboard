"""Alembic async migration environment supporting SQLite and PostgreSQL."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection

import app.db.models  # noqa: F401
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import create_engine_from_url

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _get_database_url() -> str:
    """Resolve the database URL from Alembic config override or app settings."""
    configured_url = config.get_main_option("sqlalchemy.url")
    if configured_url and configured_url != "sqlite+aiosqlite:///./data/developer_activity.db":
        return configured_url
    return get_settings().database_url


def run_migrations_offline() -> None:
    """Run migrations in offline mode emitting SQL without a live connection."""
    url = _get_database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=url.startswith("sqlite"),
    )

    with context.begin_transaction():
        context.run_migrations()


def _run_migrations_sync(connection: Connection) -> None:
    """Execute migrations against a synchronous connection bridged from AsyncEngine."""
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        render_as_batch=connection.dialect.name == "sqlite",
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    """Run migrations online using the application's async SQLAlchemy engine."""
    url = _get_database_url()
    engine = create_engine_from_url(url, echo=False)
    try:
        async with engine.connect() as connection:
            await connection.run_sync(_run_migrations_sync)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
