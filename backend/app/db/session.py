"""Async SQLAlchemy engine factory and session management for SQLite and PostgreSQL."""

from pathlib import Path
from typing import Any

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)


def _prepare_sqlite_path(database_url: str) -> bool:
    """Create parent directories for file-backed SQLite URLs.

    Args:
        database_url: Configured SQLAlchemy async database URL.

    Returns:
        True if the SQLite database is file-backed (not in-memory).
    """
    url = make_url(database_url)
    database_path = url.database
    if not database_path or database_path == ":memory:" or database_path.startswith("file::memory"):
        return False
    path = Path(database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return True


def create_engine_from_url(database_url: str, *, echo: bool = False) -> AsyncEngine:
    """Create an async SQLAlchemy engine configured for SQLite or PostgreSQL.

    Args:
        database_url: Async SQLAlchemy URL (`sqlite+aiosqlite://...` or `postgresql+asyncpg://...`).
        echo: Whether to echo SQL statements to logs.

    Returns:
        Configured AsyncEngine instance.
    """
    is_sqlite = database_url.startswith("sqlite")
    engine_kwargs: dict[str, Any] = {"echo": echo}

    if is_sqlite:
        is_file_backed = _prepare_sqlite_path(database_url)
        engine_kwargs["connect_args"] = {"timeout": 30}
        engine = create_async_engine(database_url, **engine_kwargs)

        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=30000")
            # WAL + NORMAL synchronous improves concurrent API/worker writes on SQLite.
            if is_file_backed:
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.close()

        return engine

    engine_kwargs["pool_pre_ping"] = True
    return create_async_engine(database_url, **engine_kwargs)


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Create an async sessionmaker bound to the provided engine."""
    return async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
