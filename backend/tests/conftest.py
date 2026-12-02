"""Shared pytest fixtures supporting both SQLite (aiosqlite) and PostgreSQL (asyncpg)."""

import os
from collections.abc import AsyncGenerator
from pathlib import Path

import httpx
import pytest
from cryptography.fernet import Fernet
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

import app.db.models  # noqa: F401
from app.core.config import Settings
from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.db.session import create_engine_from_url, create_session_factory
from app.domains.auth.repository import UserRepository
from app.domains.integrations.service import GitLabClientFactory
from app.main import create_app


def _database_backends() -> list[str]:
    """Return active database backends for parametrized tests."""
    backends = ["sqlite"]
    if os.environ.get("TEST_POSTGRES_URL"):
        backends.append("postgresql")
    return backends


@pytest.fixture(params=_database_backends())
def db_url(request: pytest.FixtureRequest, tmp_path: Path) -> str:
    """Resolve an isolated SQLite file URL or configured PostgreSQL test URL."""
    backend = str(request.param)
    if backend == "postgresql":
        return os.environ["TEST_POSTGRES_URL"]
    db_file = tmp_path / "test_activity.db"
    return f"sqlite+aiosqlite:///{db_file.as_posix()}"


@pytest.fixture
def test_settings(db_url: str) -> Settings:
    """Build deterministic test Settings bound to the test database."""
    return Settings(
        app_env="test",
        database_url=db_url,
        jwt_secret_key="test-jwt-secret-key-for-automated-suite-32chars",
        credential_encryption_key=Fernet.generate_key().decode("utf-8"),
        reporting_timezone="Asia/Kuala_Lumpur",
        exclude_merge_commits=True,
        unknown_author_policy="exclude",
        gitlab_collect_branch_refs=True,
    )


@pytest.fixture
async def db_engine(test_settings: Settings) -> AsyncGenerator[AsyncEngine]:
    """Create a fresh database schema per test and tear it down afterwards."""
    engine = create_engine_from_url(test_settings.database_url, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()


@pytest.fixture
def session_factory(db_engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Return an async session factory bound to the test engine."""
    return create_session_factory(db_engine)


@pytest.fixture
async def db_session(
    session_factory: async_sessionmaker[AsyncSession],
) -> AsyncGenerator[AsyncSession]:
    """Yield an async session for direct service/repository tests."""
    async with session_factory() as session:
        yield session


@pytest.fixture
async def seeded_users(
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
) -> dict[str, dict[str, str]]:
    """Create one admin user and one viewer user and return their bearer headers."""
    async with session_factory() as session:
        repo = UserRepository(session)
        admin = await repo.create(
            email="admin@gsfcorp.com",
            username="gsfadmin",
            display_name="System Administrator",
            role="admin",
            password_hash=hash_password("AdminPass123!"),
        )
        viewer = await repo.create(
            email="viewer@gsfcorp.com",
            username="gsfviewer",
            display_name="Read Only Viewer",
            role="viewer",
            password_hash=hash_password("ViewerPass123!"),
        )
        await session.commit()

    admin_token, _ = create_access_token(str(admin.id), admin.role, test_settings)
    viewer_token, _ = create_access_token(str(viewer.id), viewer.role, test_settings)
    return {
        "admin": {"Authorization": f"Bearer {admin_token}"},
        "viewer": {"Authorization": f"Bearer {viewer_token}"},
    }


def make_test_client(
    settings: Settings,
    *,
    gitlab_client_factory: GitLabClientFactory | None = None,
) -> httpx.AsyncClient:
    """Create an httpx.AsyncClient backed by ASGI transport for the FastAPI app."""
    application = create_app(settings=settings, gitlab_client_factory=gitlab_client_factory)
    transport = httpx.ASGITransport(app=application)
    return httpx.AsyncClient(transport=transport, base_url="http://testserver")


@pytest.fixture
async def api_client(
    db_engine: AsyncEngine,
    test_settings: Settings,
) -> AsyncGenerator[httpx.AsyncClient]:
    """Yield an async HTTP client targeting the FastAPI application."""
    _ = db_engine
    async with make_test_client(test_settings) as client:
        yield client
