"""Tests for authentication, RBAC enforcement, credential encryption, and secret redaction."""

import re

import httpx
import pytest

from app.core.config import Settings
from app.core.logging import redact_secrets
from app.core.security import CredentialCipher
from app.core.version import get_app_version, get_build_version


async def test_healthz_is_public(api_client: httpx.AsyncClient) -> None:
    """Health endpoint must succeed without authentication."""
    response = await api_client.get("/api/v1/healthz")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["timezone"] == "Asia/Kuala_Lumpur"
    assert re.match(r"^\d+\.\d+\.\d+(-[0-9a-f]{7})?$", body["version"])
    assert body["version"].startswith(get_app_version())


def test_build_version_honors_app_git_sha(monkeypatch: pytest.MonkeyPatch) -> None:
    """APP_GIT_SHA overrides git lookup, trims to 7 chars, and omits suffix for unknown."""
    app_ver = get_app_version()
    monkeypatch.setenv("APP_GIT_SHA", "593a55a1234567890")
    assert get_build_version() == f"{app_ver}-593a55a"

    monkeypatch.setenv("APP_GIT_SHA", "unknown")
    assert get_build_version() == app_ver


async def test_api_docs_enabled_and_toggleable(
    api_client: httpx.AsyncClient,
    test_settings: Settings,
) -> None:
    """OpenAPI, Swagger UI, and Scalar routes work by default and follow ENABLE_API_DOCS."""
    from tests.conftest import make_test_client

    response = await api_client.get("/scalar")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "/openapi.json" in response.text

    assert (await api_client.get("/docs")).status_code == 200
    assert (await api_client.get("/openapi.json")).status_code == 200

    proxied_scalar = await api_client.get("/api/scalar")
    assert proxied_scalar.status_code == 200
    assert proxied_scalar.headers["content-type"].startswith("text/html")
    assert "/api/openapi.json" in proxied_scalar.text

    proxied_docs = await api_client.get("/api/docs")
    assert proxied_docs.status_code == 200
    assert proxied_docs.headers["content-type"].startswith("text/html")
    assert "/api/openapi.json" in proxied_docs.text

    proxied_schema = await api_client.get("/api/openapi.json")
    assert proxied_schema.status_code == 200
    assert "/api/v1/healthz" in proxied_schema.json()["paths"]

    disabled_settings = test_settings.model_copy(update={"enable_api_docs": False})
    async with make_test_client(disabled_settings) as disabled_client:
        disabled_paths = (
            "/scalar",
            "/api/scalar",
            "/docs",
            "/api/docs",
            "/openapi.json",
            "/api/openapi.json",
        )
        for path in disabled_paths:
            assert (await disabled_client.get(path)).status_code == 404


async def test_login_and_me_flow(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Users can sign in with email or username and fetch their profile."""
    _ = seeded_users
    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@acme.com", "password": "AdminPass123!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    assert login_resp.json()["user"]["role"] == "admin"

    me_resp = await api_client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["username"] == "acmeadmin"

    # Username login also works.
    user_login = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "acmeviewer", "password": "ViewerPass123!"},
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


async def test_seed_admin_only_creates_admin_without_demo_data(
    db_engine: object,
    test_settings: Settings,
) -> None:
    """Admin-only seeding creates one admin, no demo rows, and is idempotent."""
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import AsyncEngine

    from app.db.seed import seed_admin_only
    from app.db.session import create_session_factory
    from app.domains.auth.models import User
    from app.domains.commits.models import Commit
    from app.domains.developers.models import Developer
    from app.domains.integrations.models import IntegrationConnection
    from app.domains.projects.models import Project

    assert isinstance(db_engine, AsyncEngine)
    factory = create_session_factory(db_engine)
    for _ in range(2):
        async with factory() as session:
            await seed_admin_only(session, test_settings)

    async with factory() as session:
        users = (await session.execute(select(User))).scalars().all()
        for model in (Developer, Project, Commit, IntegrationConnection):
            count = (await session.execute(select(func.count()).select_from(model))).scalar_one()
            assert count == 0, model.__name__

    assert len(users) == 1
    assert users[0].email == test_settings.seed_admin_email
    assert users[0].role == "admin"


async def test_seed_admin_only_rejects_empty_password(
    db_engine: object,
    test_settings: Settings,
) -> None:
    """An empty SEED_ADMIN_PASSWORD must not create an admin that cannot sign in."""
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import AsyncEngine

    from app.db.seed import seed_admin_only
    from app.db.session import create_session_factory
    from app.domains.auth.models import User

    assert isinstance(db_engine, AsyncEngine)
    factory = create_session_factory(db_engine)
    settings = test_settings.model_copy(update={"seed_admin_password": ""})
    async with factory() as session:
        with pytest.raises(ValueError, match="SEED_ADMIN_PASSWORD"):
            await seed_admin_only(session, settings)

    async with factory() as session:
        user_count = (await session.execute(select(func.count(User.id)))).scalar_one()
    assert user_count == 0


def test_jwt_secret_key_production_guard(test_settings: Settings) -> None:
    """Production refuses empty, placeholder, or short JWT_SECRET_KEY values."""
    from app.core.config import DEFAULT_JWT_SECRET_KEY
    from app.core.exceptions import AppError
    from app.core.security import create_access_token, decode_access_token
    from app.main import create_app

    for bad_secret in ("", "   ", DEFAULT_JWT_SECRET_KEY, "too-short-secret"):
        prod_settings = test_settings.model_copy(
            update={"app_env": "production", "jwt_secret_key": bad_secret}
        )
        with pytest.raises(AppError) as exc_info:
            create_access_token("user-1", "admin", prod_settings)
        assert exc_info.value.code == "invalid_jwt_secret_key"

        with pytest.raises(AppError) as decode_exc:
            decode_access_token("not-a-token", prod_settings)
        assert decode_exc.value.code == "invalid_jwt_secret_key"

        with pytest.raises(AppError) as app_exc:
            create_app(prod_settings)
        assert app_exc.value.code == "invalid_jwt_secret_key"

    valid_prod = test_settings.model_copy(
        update={
            "app_env": "production",
            "jwt_secret_key": "a-strong-random-production-jwt-secret-key-64-chars-minimum",
        }
    )
    token, _ = create_access_token("user-1", "admin", valid_prod)
    payload = decode_access_token(token, valid_prod)
    assert payload["sub"] == "user-1"

    # Development keeps working with the default placeholder secret.
    dev_settings = test_settings.model_copy(
        update={"app_env": "development", "jwt_secret_key": DEFAULT_JWT_SECRET_KEY}
    )
    dev_token, _ = create_access_token("user-1", "admin", dev_settings)
    assert decode_access_token(dev_token, dev_settings)["sub"] == "user-1"


async def test_self_service_change_password(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Any signed-in user (including viewers) can update their password using 8-16 char policy."""
    # Unauthenticated request is rejected.
    unauth = await api_client.post(
        "/api/v1/me/password",
        json={"current_password": "ViewerPass123!", "new_password": "NewViewer456"},
    )
    assert unauth.status_code == 401

    viewer_headers = seeded_users["viewer"]

    # Wrong current password returns 422 without invalidating the session.
    wrong_current = await api_client.post(
        "/api/v1/me/password",
        headers=viewer_headers,
        json={"current_password": "WrongPassword!", "new_password": "NewViewer456"},
    )
    assert wrong_current.status_code == 422
    assert wrong_current.json()["error"]["code"] == "invalid_current_password"

    # Reusing the same password is rejected.
    unchanged = await api_client.post(
        "/api/v1/me/password",
        headers=viewer_headers,
        json={"current_password": "ViewerPass123!", "new_password": "ViewerPass123!"},
    )
    assert unchanged.status_code == 422

    # Passwords violating the 8-16 char rule (length, missing letter/digit, or spaces)
    # fail schema validation.
    for invalid_pw in (
        "short1A",
        "TooLongAlnumPass123",
        "Space Pass12",
        "LettersOnly!",
        "12345678",
    ):
        rejected = await api_client.post(
            "/api/v1/me/password",
            headers=viewer_headers,
            json={"current_password": "ViewerPass123!", "new_password": invalid_pw},
        )
        assert rejected.status_code == 422, invalid_pw

    # Valid 8-16 character password with letters, numbers, and symbols succeeds.
    updated = await api_client.post(
        "/api/v1/me/password",
        headers=viewer_headers,
        json={"current_password": "ViewerPass123!", "new_password": "Q$PW2lF@nCl0ud"},
    )
    assert updated.status_code == 200
    assert updated.json() == {"status": "password_updated"}

    old_login = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "viewer@acme.com", "password": "ViewerPass123!"},
    )
    assert old_login.status_code == 401

    new_login = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "viewer@acme.com", "password": "Q$PW2lF@nCl0ud"},
    )
    assert new_login.status_code == 200
    assert new_login.json()["user"]["username"] == "acmeviewer"
    assert new_login.json()["user"]["must_change_password"] is False
