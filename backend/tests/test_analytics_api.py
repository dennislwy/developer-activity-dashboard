"""Tests for analytics summary, breakdown, daily zero-fill, TZ boundaries, and empty filters."""

from datetime import UTC, date, datetime

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.security import CredentialCipher
from app.domains.commits.models import Commit
from app.domains.developers.models import Developer
from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.models import Project


async def _seed_analytics_fixture(
    session: AsyncSession,
    settings: Settings,
) -> dict[str, str]:
    """Insert deterministic developers, projects, and boundary-spanning commits."""
    cipher = CredentialCipher(settings)
    conn = IntegrationConnection(
        provider="gitlab",
        name="GSF GitLab",
        base_url="https://gitlab.example.com",
        encrypted_credential=cipher.encrypt("token"),
        status="connected",
        is_active=True,
    )
    session.add(conn)
    await session.flush()

    dev1 = Developer(display_name="Dennis", role="Software Developer", color="#603fe1")
    dev2 = Developer(display_name="Yew Soon", role="Software Developer", color="#159b89")
    session.add_all([dev1, dev2])
    await session.flush()

    proj1 = Project(
        connection_id=conn.id,
        gitlab_project_id=101,
        name="Face Recognition",
        repository_path="gsf/fr-processing-worker",
        web_url="https://gitlab.example.com/gsf/fr-processing-worker",
        default_branch="main",
        color="#603fe1",
    )
    proj2 = Project(
        connection_id=conn.id,
        gitlab_project_id=102,
        name="Attendance",
        repository_path="gsf/attendance",
        web_url="https://gitlab.example.com/gsf/attendance",
        default_branch="main",
        color="#159b89",
    )
    session.add_all([proj1, proj2])
    await session.flush()

    # Asia/Kuala_Lumpur is UTC+8.
    # 2026-11-25T16:00:00Z == 2026-11-26 00:00:00 +08:00 (INCLUDED on 2026-11-26)
    # 2026-11-25T15:59:59Z == 2026-11-25 23:59:59 +08:00 (EXCLUDED from 2026-11-26..2026-11-28)
    # 2026-11-28T16:00:00Z == 2026-11-29 00:00:00 +08:00 (EXCLUDED half-open end bound)
    commits = [
        Commit(
            project_id=proj1.id,
            sha="a" * 40,
            author_name="Dennis",
            author_email="dennis@gsfcorp.com",
            developer_id=dev1.id,
            authored_at=datetime(2026, 11, 25, 16, 0, 0, tzinfo=UTC),
            committed_at=datetime(2026, 11, 25, 16, 0, 0, tzinfo=UTC),
            report_date=date(2026, 11, 26),
            title="Start midnight boundary",
            message="Start midnight boundary",
            parent_count=1,
            additions=600,
            deletions=300,
            stats_complete=True,
            web_url="https://gitlab.example.com/commit/a",
        ),
        Commit(
            project_id=proj2.id,
            sha="b" * 40,
            author_name="Yew Soon",
            author_email="yew.soon@gsfcorp.com",
            developer_id=dev2.id,
            authored_at=datetime(2026, 11, 28, 15, 59, 59, tzinfo=UTC),
            committed_at=datetime(2026, 11, 28, 15, 59, 59, tzinfo=UTC),
            report_date=date(2026, 11, 28),
            title="End local day commit",
            message="End local day commit",
            parent_count=1,
            additions=400,
            deletions=200,
            stats_complete=True,
            web_url="https://gitlab.example.com/commit/b",
        ),
        # Excluded: 1 second before local midnight on 2026-11-26.
        Commit(
            project_id=proj1.id,
            sha="c" * 40,
            author_name="Dennis",
            author_email="dennis@gsfcorp.com",
            developer_id=dev1.id,
            authored_at=datetime(2026, 11, 25, 15, 59, 59, tzinfo=UTC),
            committed_at=datetime(2026, 11, 25, 15, 59, 59, tzinfo=UTC),
            report_date=date(2026, 11, 25),
            title="Before range",
            message="Before range",
            parent_count=1,
            additions=999,
            deletions=1,
            stats_complete=True,
            web_url="https://gitlab.example.com/commit/c",
        ),
        # Excluded: exact local midnight on 2026-11-29 (half-open upper bound).
        Commit(
            project_id=proj1.id,
            sha="d" * 40,
            author_name="Dennis",
            author_email="dennis@gsfcorp.com",
            developer_id=dev1.id,
            authored_at=datetime(2026, 11, 28, 16, 0, 0, tzinfo=UTC),
            committed_at=datetime(2026, 11, 28, 16, 0, 0, tzinfo=UTC),
            report_date=date(2026, 11, 29),
            title="After range",
            message="After range",
            parent_count=1,
            additions=888,
            deletions=2,
            stats_complete=True,
            web_url="https://gitlab.example.com/commit/d",
        ),
        # Excluded by default: merge commit (parent_count == 2).
        Commit(
            project_id=proj1.id,
            sha="e" * 40,
            author_name="Dennis",
            author_email="dennis@gsfcorp.com",
            developer_id=dev1.id,
            authored_at=datetime(2026, 11, 27, 4, 0, 0, tzinfo=UTC),
            committed_at=datetime(2026, 11, 27, 4, 0, 0, tzinfo=UTC),
            report_date=date(2026, 11, 27),
            title="Merge branch",
            message="Merge branch",
            parent_count=2,
            additions=5000,
            deletions=2000,
            stats_complete=True,
            web_url="https://gitlab.example.com/commit/e",
        ),
    ]
    session.add_all(commits)
    await session.commit()

    return {
        "dev1": str(dev1.id),
        "dev2": str(dev2.id),
        "proj1": str(proj1.id),
        "proj2": str(proj2.id),
    }


async def test_analytics_summary_breakdown_daily_and_midnight_boundaries(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify summary reconciliation, contribution %, midnight boundaries, and zero-filled days."""
    async with session_factory() as session:
        ids = await _seed_analytics_fixture(session, test_settings)

    headers = seeded_users["viewer"]
    params = {"from": "2026-11-26", "to": "2026-11-28"}

    summary_resp = await api_client.get("/api/v1/analytics/summary", headers=headers, params=params)
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["from"] == "2026-11-26"
    assert summary["to"] == "2026-11-28"
    assert summary["totals"] == {
        "added": 1000,
        "removed": 500,
        "total_lines": 1500,
        "commits": 2,
        "active_projects": 2,
        "active_developers": 2,
    }
    by_dev = {item["developer_id"]: item for item in summary["developers"]}
    assert by_dev[ids["dev1"]]["contribution_percent"] == 60.0
    assert by_dev[ids["dev2"]]["contribution_percent"] == 40.0

    breakdown_resp = await api_client.get(
        "/api/v1/analytics/breakdown", headers=headers, params=params
    )
    assert breakdown_resp.status_code == 200
    breakdown_items = breakdown_resp.json()["items"]
    assert sum(item["total_lines"] for item in breakdown_items) == 1500

    # 2026-11-27 has zero activity (merge commit excluded) and must still appear.
    daily_dev_resp = await api_client.get(
        "/api/v1/analytics/daily",
        headers=headers,
        params={**params, "stack_by": "developer"},
    )
    assert daily_dev_resp.status_code == 200
    days = daily_dev_resp.json()["days"]
    assert [d["date"] for d in days] == ["2026-11-26", "2026-11-27", "2026-11-28"]
    assert [d["weekday"] for d in days] == ["Thu", "Fri", "Sat"]
    assert [d["total_lines"] for d in days] == [900, 0, 600]

    # Daily stacked by project for a single developer.
    daily_proj_resp = await api_client.get(
        "/api/v1/analytics/daily",
        headers=headers,
        params={**params, "stack_by": "project", "developer_ids": ids["dev1"]},
    )
    assert daily_proj_resp.status_code == 200
    proj_days = daily_proj_resp.json()["days"]
    assert proj_days[0]["total_lines"] == 900
    assert proj_days[2]["total_lines"] == 0
    assert {s["id"] for s in proj_days[0]["series"]} == {ids["proj1"], ids["proj2"]}


async def test_explicit_empty_filter_returns_zero_totals(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Explicit empty developer_ids or project_ids must yield zero totals, not all data."""
    async with session_factory() as session:
        await _seed_analytics_fixture(session, test_settings)

    headers = seeded_users["viewer"]
    resp = await api_client.get(
        "/api/v1/analytics/summary",
        headers=headers,
        params={"from": "2026-11-26", "to": "2026-11-28", "developer_ids": ""},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["totals"]["total_lines"] == 0
    assert body["totals"]["commits"] == 0
    assert body["developers"] == []
    assert body["projects"] == []

    # Invalid date order returns 422.
    bad_resp = await api_client.get(
        "/api/v1/analytics/summary",
        headers=headers,
        params={"from": "2026-11-29", "to": "2026-11-26"},
    )
    assert bad_resp.status_code == 422
