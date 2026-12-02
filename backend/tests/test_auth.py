"""Tests for authentication, RBAC enforcement, credential encryption, and secret redaction."""

import httpx

from app.core.config import Settings
from app.core.logging import redact_secrets
from app.core.security import CredentialCipher


async def test_healthz_is_public(api_client: httpx.AsyncClient) -> None:
    """Health endpoint must succeed without authentication."""
    response = await api_client.get("/api/v1/healthz")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["timezone"] == "Asia/Kuala_Lumpur"


async def test_scalar_docs_enabled_and_toggleable(
    api_client: httpx.AsyncClient,
    test_settings: Settings,
) -> None:
    """Scalar API reference is served at /scalar by default and can be disabled via settings."""
    from tests.conftest import make_test_client

    response = await api_client.get("/scalar")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "/openapi.json" in response.text

    disabled_settings = test_settings.model_copy(update={"enable_scalar_docs": False})
    async with make_test_client(disabled_settings) as disabled_client:
        disabled_resp = await disabled_client.get("/scalar")
        assert disabled_resp.status_code == 404


async def test_login_and_me_flow(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Users can sign in with email or username and fetch their profile."""
    _ = seeded_users
    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@gsfcorp.com", "password": "AdminPass123!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    assert login_resp.json()["user"]["role"] == "admin"

    me_resp = await api_client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["username"] == "gsfadmin"

    # Username login also works.
    user_login = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "gsfviewer", "password": "ViewerPass123!"},
    )
    assert user_login.status_code == 200
    assert user_login.json()["user"]["role"] == "viewer"


async def test_unauthenticated_and_viewer_rbac(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Protected routes reject unauthenticated callers; admin routes reject viewers."""
    assert (await api_client.get("/api/v1/developers")).status_code == 401
    assert (await api_client.get("/api/v1/analytics/summary")).status_code == 401

    viewer_headers = seeded_users["viewer"]
    assert (await api_client.get("/api/v1/developers", headers=viewer_headers)).status_code == 200
    assert (
        await api_client.get("/api/v1/integrations/providers", headers=viewer_headers)
    ).status_code == 403
    assert (
        await api_client.post(
            "/api/v1/sync/runs",
            headers=viewer_headers,
            json={},
        )
    ).status_code == 403


def test_credential_cipher_and_secret_redaction(test_settings: Settings) -> None:
    """Tokens encrypt/decrypt cleanly and sensitive token strings are redacted from logs."""
    cipher = CredentialCipher(test_settings)
    raw = "glpat-super-secret-token-12345"
    encrypted = cipher.encrypt(raw)
    assert encrypted != raw
    assert cipher.decrypt(encrypted) == raw

    sanitized = redact_secrets(f"Request failed with PRIVATE-TOKEN: {raw} and glpat-abc_999")
    assert raw not in sanitized
    assert "glpat-abc_999" not in sanitized
    assert "[REDACTED]" in sanitized


async def test_seed_demo_data_is_idempotent(
    db_engine: object,
    test_settings: Settings,
) -> None:
    """Running seed_demo_data twice creates 4 developers, 4 projects, and no duplicates."""
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import AsyncEngine

    from app.db.seed import seed_demo_data
    from app.db.session import create_session_factory
    from app.domains.commits.models import Commit
    from app.domains.developers.models import Developer
    from app.domains.projects.models import Project

    assert isinstance(db_engine, AsyncEngine)
    factory = create_session_factory(db_engine)
    async with factory() as session:
        await seed_demo_data(session, test_settings)
        first_commit_count = (await session.execute(select(func.count(Commit.id)))).scalar_one()
        assert first_commit_count > 0

    async with factory() as session:
        await seed_demo_data(session, test_settings)
        dev_count = (await session.execute(select(func.count(Developer.id)))).scalar_one()
        proj_count = (await session.execute(select(func.count(Project.id)))).scalar_one()
        second_commit_count = (await session.execute(select(func.count(Commit.id)))).scalar_one()

    assert dev_count == 4
    assert proj_count == 4
    assert second_commit_count == first_commit_count
