"""Tests for persisted system logs, RBAC, automatic event capture, and querying."""

from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.exceptions import UpstreamError
from app.domains.logs.service import SystemLogService
from app.main import create_app


async def test_system_logs_requires_admin(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """GET /api/v1/system/logs must reject unauthenticated callers (401) and viewers (403)."""
    unauth = await api_client.get("/api/v1/system/logs")
    assert unauth.status_code == 401

    viewer = await api_client.get("/api/v1/system/logs", headers=seeded_users["viewer"])
    assert viewer.status_code == 403

    admin = await api_client.get("/api/v1/system/logs", headers=seeded_users["admin"])
    assert admin.status_code == 200
    body = admin.json()
    assert body["page"] == 1
    assert body["page_size"] == 25
    assert body["total_pages"] >= 1
    assert set(body["counts"].keys()) == {"total", "info", "warning", "error"}


async def test_system_logs_captures_auth_users_and_errors_without_leaking_secrets(
    api_client: httpx.AsyncClient,
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Auth, user admin, and 5xx error events are persisted with secrets redacted."""
    admin_headers = seeded_users["admin"]

    # Failed login writes WARNING without leaking password.
    bad_pw = "WrongSecretPass9"
    failed_login = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@acme.com", "password": bad_pw},
    )
    assert failed_login.status_code == 401

    # Logout writes INFO auth.logout.
    logout_resp = await api_client.post("/api/v1/auth/logout", headers=admin_headers)
    assert logout_resp.status_code == 200

    # Create and delete a user account writes users.created and users.deleted.
    created_resp = await api_client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "logcheck@acme.com",
            "username": "logcheck",
            "display_name": "Log Check",
            "role": "viewer",
            "password": "ValidPassword9!",
        },
    )
    assert created_resp.status_code == 201
    created_id = created_resp.json()["id"]

    # Valid login writes INFO auth.login.succeeded without leaking password.
    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "logcheck@acme.com", "password": "ValidPassword9!"},
    )
    assert login_resp.status_code == 200

    deleted_resp = await api_client.delete(f"/api/v1/users/{created_id}", headers=admin_headers)
    assert deleted_resp.status_code == 204

    # Server 5xx error writes ERROR system log and redacts GitLab token patterns.
    boom_app = create_app(test_settings)

    @boom_app.get("/api/v1/_test/boom")
    async def boom_route() -> None:
        raise UpstreamError(
            "Upstream failed with glpat-supersecrettoken123",
            code="gitlab_boom",
            status_code=502,
        )

    transport = httpx.ASGITransport(app=boom_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as boom_client:
        boom_resp = await boom_client.get("/api/v1/_test/boom")
    assert boom_resp.status_code == 502
    await boom_app.state.engine.dispose()

    all_logs = (
        await api_client.get("/api/v1/system/logs?page_size=100", headers=admin_headers)
    ).json()
    events = {item["event"] for item in all_logs["items"]}
    assert {
        "auth.login.succeeded",
        "auth.login.failed",
        "auth.logout",
        "users.created",
        "users.deleted",
        "api.gitlab_boom",
    }.issubset(events)

    serialized = str(all_logs)
    assert bad_pw not in serialized
    assert "ValidPassword9!" not in serialized
    assert "glpat-supersecrettoken123" not in serialized

    boom_entry = next(item for item in all_logs["items"] if item["event"] == "api.gitlab_boom")
    assert boom_entry["level"] == "ERROR"
    assert boom_entry["category"] == "system"
    assert "[REDACTED]" in boom_entry["message"]

    failed_entry = next(item for item in all_logs["items"] if item["event"] == "auth.login.failed")
    assert failed_entry["level"] == "WARNING"
    assert failed_entry["category"] == "auth"
    assert failed_entry["status_code"] == 401


async def test_system_logs_filtering_search_dates_and_pagination(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Filtering by level, category, source, date window, text search, and pagination works."""
    admin_headers = seeded_users["admin"]

    async with session_factory() as session:
        service = SystemLogService(session, test_settings)
        old_entry = await service.record(
            level="ERROR",
            category="sync",
            event="sync.run.failed",
            source="worker",
            actor_label="worker",
            message="Worker failed for alpha-repo timeout",
            details={"repo": "alpha-repo"},
            commit=False,
        )
        old_entry.created_at = datetime(2026, 11, 1, 2, 0, tzinfo=UTC)

        await service.record(
            level="ERROR",
            category="sync",
            event="sync.run.failed",
            source="worker",
            actor_label="worker",
            message="Worker failed for beta-repo rate limit",
            details={"repo": "beta-repo"},
            commit=False,
        )
        await service.record(
            level="WARNING",
            category="sync",
            event="sync.metadata.failed",
            source="worker",
            actor_label="worker",
            message="Metadata refresh warning for gamma-repo",
            commit=False,
        )
        await session.commit()

    # Worker source filter + severity counts exclude level filter itself.
    worker_resp = (
        await api_client.get(
            "/api/v1/system/logs?source=worker&level=ERROR",
            headers=admin_headers,
        )
    ).json()
    assert worker_resp["total"] == 2
    assert worker_resp["counts"] == {"total": 3, "info": 0, "warning": 1, "error": 2}
    assert all(
        item["source"] == "worker" and item["level"] == "ERROR" for item in worker_resp["items"]
    )

    # Search query matches message and JSON details.
    search_resp = (
        await api_client.get("/api/v1/system/logs?q=beta-repo", headers=admin_headers)
    ).json()
    assert search_resp["total"] == 1
    assert "beta-repo" in search_resp["items"][0]["message"]

    # Date filter excludes November record when querying today only.
    today = datetime.now(test_settings.timezone).date().isoformat()
    today_resp = (
        await api_client.get(
            f"/api/v1/system/logs?source=worker&from={today}&to={today}",
            headers=admin_headers,
        )
    ).json()
    assert today_resp["total"] == 2
    assert all("alpha-repo" not in item["message"] for item in today_resp["items"])

    # Invalid range returns 422.
    bad_range = await api_client.get(
        "/api/v1/system/logs?from=2026-12-10&to=2026-12-01",
        headers=admin_headers,
    )
    assert bad_range.status_code == 422

    # Pagination page_size=1 splits worker logs cleanly across 3 pages.
    page1 = (
        await api_client.get(
            "/api/v1/system/logs?source=worker&page=1&page_size=1",
            headers=admin_headers,
        )
    ).json()
    page2 = (
        await api_client.get(
            "/api/v1/system/logs?source=worker&page=2&page_size=1",
            headers=admin_headers,
        )
    ).json()
    assert page1["total"] == 3
    assert page1["total_pages"] == 3
    assert len(page1["items"]) == 1
    assert len(page2["items"]) == 1
    assert page1["items"][0]["id"] != page2["items"][0]["id"]

    # Retention pruning deletes only logs older than the cutoff.
    async with session_factory() as session:
        service = SystemLogService(session, test_settings)
        deleted = await service.prune_expired(retention_days=30)
    assert deleted >= 1
    remaining_alpha = (
        await api_client.get("/api/v1/system/logs?q=alpha-repo", headers=admin_headers)
    ).json()
    assert remaining_alpha["total"] == 0
    assert (datetime.now(UTC) - timedelta(days=1)) is not None


async def test_system_logs_csv_export_filters_and_rbac(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Admin can export filtered system logs as formula-safe CSV; viewer receives 403."""
    admin_headers = seeded_users["admin"]
    viewer_headers = seeded_users["viewer"]

    async with session_factory() as session:
        service = SystemLogService(session, test_settings)
        await service.record(
            level="ERROR",
            category="sync",
            event="sync.run.failed",
            source="worker",
            actor_label="worker",
            message="=SUM(A1:A2) sync timeout",
            commit=True,
        )

    forbidden = await api_client.get("/api/v1/system/logs/export.csv", headers=viewer_headers)
    assert forbidden.status_code == 403

    export_resp = await api_client.get(
        "/api/v1/system/logs/export.csv",
        headers=admin_headers,
        params={"level": "ERROR", "source": "worker"},
    )
    assert export_resp.status_code == 200
    assert "text/csv" in export_resp.headers["content-type"]
    assert "Date,Time,Level,Category,Source,Event,Message" in export_resp.text
    assert "'=SUM(A1:A2) sync timeout" in export_resp.text
