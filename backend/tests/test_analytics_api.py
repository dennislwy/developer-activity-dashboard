"""Tests for analytics summary, breakdown, daily zero-fill, TZ boundaries, and empty filters."""

from datetime import UTC, date, datetime

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.security import CredentialCipher
from app.domains.commits.models import Commit, CommitFile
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
        name="ACME GitLab",
        base_url="https://gitlab.example.com",
        encrypted_credential=cipher.encrypt("token"),
        status="connected",
        is_active=True,
    )
    session.add(conn)
    await session.flush()

    dev1 = Developer(display_name="Dennis", role="Software Developer", color="#603fe1")
    dev2 = Developer(display_name="Ali", role="Software Developer", color="#159b89")
    session.add_all([dev1, dev2])
    await session.flush()

    proj1 = Project(
        connection_id=conn.id,
        gitlab_project_id=101,
        name="Face Recognition",
        repository_path="acme/fr-processing-worker",
        web_url="https://gitlab.com/acme/fr-processing-worker",
        default_branch="main",
        color="#603fe1",
    )
    proj2 = Project(
        connection_id=conn.id,
        gitlab_project_id=102,
        name="Attendance",
        repository_path="acme/attendance",
        web_url="https://gitlab.com/acme/attendance",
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
            author_email="dennis@acme.com",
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
            author_name="Ali",
            author_email="ali@acme.com",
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
            author_email="dennis@acme.com",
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
            author_email="dennis@acme.com",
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
            author_email="dennis@acme.com",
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


async def test_analytics_time_distribution_weekdays_and_hours(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify weekday (Mon-Sun) and hour (00-23) bucketing in reporting TZ and filter scoping."""
    async with session_factory() as session:
        ids = await _seed_analytics_fixture(session, test_settings)

    headers = seeded_users["viewer"]
    params = {"from": "2026-11-26", "to": "2026-11-28"}

    resp = await api_client.get(
        "/api/v1/analytics/time-distribution",
        headers=headers,
        params={**params, "stack_by": "developer"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["stack_by"] == "developer"
    assert body["timezone"] == "Asia/Kuala_Lumpur"

    weekdays = body["weekdays"]
    assert [w["weekday"] for w in weekdays] == ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    assert [w["weekday_index"] for w in weekdays] == [0, 1, 2, 3, 4, 5, 6]
    # 2026-11-26 is Thursday (index 3, 900 lines), 2026-11-28 is Saturday (index 5, 600 lines).
    assert [w["total_lines"] for w in weekdays] == [0, 0, 0, 900, 0, 600, 0]
    assert [w["commits"] for w in weekdays] == [0, 0, 0, 1, 0, 1, 0]

    hours = body["hours"]
    assert len(hours) == 24
    assert hours[0]["label"] == "00:00"
    assert hours[23]["label"] == "23:00"
    # Commit 'a' is 2026-11-25T16:00:00Z -> 00:00 +08:00; commit 'b' is 15:59:59Z -> 23:59 +08:00.
    assert hours[0]["total_lines"] == 900
    assert hours[0]["commits"] == 1
    assert hours[23]["total_lines"] == 600
    assert hours[23]["commits"] == 1
    assert sum(h["total_lines"] for h in hours[1:23]) == 0

    # Project detail scope: stack_by=developer locked to proj1.
    proj_resp = await api_client.get(
        "/api/v1/analytics/time-distribution",
        headers=headers,
        params={**params, "stack_by": "developer", "project_ids": ids["proj1"]},
    )
    assert proj_resp.status_code == 200
    proj_body = proj_resp.json()
    assert [w["total_lines"] for w in proj_body["weekdays"]] == [0, 0, 0, 900, 0, 0, 0]
    assert proj_body["hours"][0]["total_lines"] == 900
    assert proj_body["hours"][23]["total_lines"] == 0

    # Developer detail scope: stack_by=project locked to dev2.
    dev_resp = await api_client.get(
        "/api/v1/analytics/time-distribution",
        headers=headers,
        params={**params, "stack_by": "project", "developer_ids": ids["dev2"]},
    )
    assert dev_resp.status_code == 200
    dev_body = dev_resp.json()
    assert dev_body["stack_by"] == "project"
    assert [w["total_lines"] for w in dev_body["weekdays"]] == [0, 0, 0, 0, 0, 600, 0]
    assert dev_body["hours"][23]["total_lines"] == 600
    sat_series = {item["id"]: item for item in dev_body["weekdays"][5]["series"]}
    assert sat_series[ids["proj2"]]["added"] == 400
    assert sat_series[ids["proj2"]]["removed"] == 200
    assert sat_series[ids["proj2"]]["commits"] == 1

    # Explicit empty selection returns zero-filled weekday & hour shells with empty series.
    empty_resp = await api_client.get(
        "/api/v1/analytics/time-distribution",
        headers=headers,
        params={**params, "stack_by": "developer", "developer_ids": ""},
    )
    assert empty_resp.status_code == 200
    empty_body = empty_resp.json()
    assert len(empty_body["weekdays"]) == 7
    assert len(empty_body["hours"]) == 24
    assert all(w["total_lines"] == 0 and w["series"] == [] for w in empty_body["weekdays"])
    assert all(h["total_lines"] == 0 and h["series"] == [] for h in empty_body["hours"])


async def test_dynamic_timezone_override_across_analytics_and_exports(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify optional ?tz= overrides date boundaries, daily/weekday/hour buckets, and CSV times."""
    async with session_factory() as session:
        await _seed_analytics_fixture(session, test_settings)

    headers = seeded_users["viewer"]

    # Commit 'a' (16:00:00Z, 900 lines) is 2026-11-26 00:00 MYT, but 2026-11-25 11:00 EST.
    # Commit 'c' (15:59:59Z, 1000 lines) is 2026-11-25 23:59 MYT, and 2026-11-25 10:59 EST.
    # Querying 2026-11-25..2026-11-26 in America/New_York puts both commits (1900 lines)
    # on 2026-11-25 and zero lines on 2026-11-26.
    ny_params = {"from": "2026-11-25", "to": "2026-11-26", "tz": "America/New_York"}

    summary_resp = await api_client.get(
        "/api/v1/analytics/summary", headers=headers, params=ny_params
    )
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["timezone"] == "America/New_York"
    assert summary["totals"]["total_lines"] == 1900
    assert summary["totals"]["commits"] == 2

    daily_resp = await api_client.get(
        "/api/v1/analytics/daily",
        headers=headers,
        params={**ny_params, "stack_by": "developer"},
    )
    assert daily_resp.status_code == 200
    daily = daily_resp.json()
    assert daily["timezone"] == "America/New_York"
    assert [d["date"] for d in daily["days"]] == ["2026-11-25", "2026-11-26"]
    assert [d["total_lines"] for d in daily["days"]] == [1900, 0]

    td_resp = await api_client.get(
        "/api/v1/analytics/time-distribution",
        headers=headers,
        params={**ny_params, "stack_by": "developer"},
    )
    assert td_resp.status_code == 200
    td = td_resp.json()
    assert td["timezone"] == "America/New_York"
    # 2026-11-25 is Wednesday (index 2): 1000 lines at 10:59 EST and 900 lines at 11:00 EST.
    assert [w["total_lines"] for w in td["weekdays"]] == [0, 0, 1900, 0, 0, 0, 0]
    assert td["hours"][10]["total_lines"] == 1000
    assert td["hours"][11]["total_lines"] == 900
    assert td["hours"][0]["total_lines"] == 0

    csv_resp = await api_client.get("/api/v1/commits/export.csv", headers=headers, params=ny_params)
    assert csv_resp.status_code == 200
    assert "2026-11-25,11:00" in csv_resp.text
    assert "2026-11-25,10:59" in csv_resp.text

    # Invalid IANA timezone returns 422 with code 'invalid_timezone'.
    bad_tz_resp = await api_client.get(
        "/api/v1/analytics/summary",
        headers=headers,
        params={"from": "2026-11-25", "to": "2026-11-26", "tz": "Mars/Olympus"},
    )
    assert bad_tz_resp.status_code == 422
    assert bad_tz_resp.json()["error"]["code"] == "invalid_timezone"


async def test_period_comparison_deltas_and_summary_csv_exports(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify period-over-period deltas on /analytics/summary and summary CSV exports."""
    async with session_factory() as session:
        ids = await _seed_analytics_fixture(session, test_settings)

    headers = seeded_users["viewer"]
    # Current: 2026-11-26..2026-11-28 (3 days) -> 1500 lines, 2 commits (dev1: 900, dev2: 600).
    # Previous: 2026-11-23..2026-11-25 (3 days) -> commit 'c' on 2026-11-25 (dev1: 1000, 1 commit).
    params = {"from": "2026-11-26", "to": "2026-11-28"}

    summary_resp = await api_client.get("/api/v1/analytics/summary", headers=headers, params=params)
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    comp = summary["comparison"]
    assert comp is not None
    assert comp["previous_from"] == "2026-11-23"
    assert comp["previous_to"] == "2026-11-25"
    assert comp["period_days"] == 3
    assert comp["previous_totals"]["total_lines"] == 1000
    assert comp["previous_totals"]["commits"] == 1
    assert comp["deltas"]["total_lines"]["diff"] == 500
    assert comp["deltas"]["total_lines"]["percent"] == 50.0
    assert comp["deltas"]["commits"]["percent"] == 100.0

    dev_deltas = {item["id"]: item for item in comp["developers"]}
    # dev1 went from 1000 -> 900 (-10.0%); dev2 went from 0 -> 600 (percent None = "New").
    assert dev_deltas[ids["dev1"]]["total_lines_delta_percent"] == -10.0
    assert dev_deltas[ids["dev2"]]["previous_total_lines"] == 0
    assert dev_deltas[ids["dev2"]]["total_lines_delta_percent"] is None

    # compare=false omits comparison payload.
    no_comp_resp = await api_client.get(
        "/api/v1/analytics/summary",
        headers=headers,
        params={**params, "compare": "false"},
    )
    assert no_comp_resp.status_code == 200
    assert no_comp_resp.json()["comparison"] is None

    # Developer summary CSV export.
    dev_csv_resp = await api_client.get(
        "/api/v1/analytics/summary/export.csv",
        headers=headers,
        params={**params, "group_by": "developer"},
    )
    assert dev_csv_resp.status_code == 200
    assert "text/csv" in dev_csv_resp.headers["content-type"]
    assert "Developer,Role,Commits,Lines added,Lines removed,Total lines" in dev_csv_resp.text
    expected_dev_row = "Dennis,Software Developer,1,600,300,900,300,900.0,66.7%,60.0%,1,1000,-10.0%"
    assert expected_dev_row in dev_csv_resp.text

    # Project summary CSV export.
    proj_csv_resp = await api_client.get(
        "/api/v1/analytics/summary/export.csv",
        headers=headers,
        params={**params, "group_by": "project"},
    )
    assert proj_csv_resp.status_code == 200
    assert "Project,Repository,Commits,Lines added,Lines removed,Total lines" in proj_csv_resp.text
    assert "Face Recognition,acme/fr-processing-worker,1,600,300,900" in proj_csv_resp.text


async def test_commit_insights_and_outlier_cap_filtering(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify commit size buckets, churn stats, and max_commit_lines outlier cap."""
    async with session_factory() as session:
        await _seed_analytics_fixture(session, test_settings)

    headers = seeded_users["viewer"]
    params = {"from": "2026-11-26", "to": "2026-11-28"}

    # Without cap: 2 commits (900 lines and 600 lines -> both in xl bucket).
    resp = await api_client.get("/api/v1/analytics/commit-insights", headers=headers, params=params)
    assert resp.status_code == 200
    body = resp.json()
    assert body["max_commit_lines"] is None
    assert body["summary"]["total_commits"] == 2
    assert body["summary"]["added"] == 1000
    assert body["summary"]["removed"] == 500
    assert body["summary"]["net_lines"] == 500
    assert body["summary"]["addition_ratio_percent"] == 66.7
    assert body["summary"]["deletion_ratio_percent"] == 33.3
    assert body["summary"]["avg_lines_per_commit"] == 750.0
    assert body["summary"]["median_lines_per_commit"] == 750.0
    assert body["summary"]["max_commit_lines_observed"] == 900
    assert body["summary"]["outlier_commits_excluded"] == 0
    buckets = {item["key"]: item for item in body["size_buckets"]}
    assert buckets["xl"]["commits"] == 2
    assert buckets["xl"]["percent_commits"] == 100.0

    # With max_commit_lines=700: excludes the 900-line commit across summary and commit-insights.
    capped_params = {**params, "max_commit_lines": 700}
    capped_summary = (
        await api_client.get("/api/v1/analytics/summary", headers=headers, params=capped_params)
    ).json()
    assert capped_summary["totals"]["commits"] == 1
    assert capped_summary["totals"]["total_lines"] == 600

    capped_insights = (
        await api_client.get(
            "/api/v1/analytics/commit-insights", headers=headers, params=capped_params
        )
    ).json()
    assert capped_insights["max_commit_lines"] == 700
    assert capped_insights["summary"]["total_commits"] == 1
    assert capped_insights["summary"]["outlier_commits_excluded"] == 1
    assert capped_insights["summary"]["max_commit_lines_observed"] == 600


async def test_file_language_and_hotspot_analytics(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify language breakdown, file hotspots, directory hotspots, and excluded file filtering."""
    async with session_factory() as session:
        ids = await _seed_analytics_fixture(session, test_settings)
        # Mark commits a and b as files_indexed and attach counted + excluded CommitFile rows.
        from sqlalchemy import select

        commits = (
            (await session.execute(select(Commit).where(Commit.sha.in_(["a" * 40, "b" * 40]))))
            .scalars()
            .all()
        )
        by_sha = {c.sha: c for c in commits}
        by_sha["a" * 40].files_indexed = True
        by_sha["b" * 40].files_indexed = True
        session.add_all(
            [
                CommitFile(
                    commit_id=by_sha["a" * 40].id,
                    file_path="backend/app/service.py",
                    additions=400,
                    deletions=100,
                    is_generated=False,
                    is_excluded=False,
                ),
                CommitFile(
                    commit_id=by_sha["a" * 40].id,
                    file_path="frontend/src/App.tsx",
                    additions=200,
                    deletions=200,
                    is_generated=False,
                    is_excluded=False,
                ),
                # Excluded lockfile must not appear in languages or hotspots.
                CommitFile(
                    commit_id=by_sha["a" * 40].id,
                    file_path="pnpm-lock.yaml",
                    additions=5000,
                    deletions=1000,
                    is_generated=True,
                    is_excluded=True,
                ),
                CommitFile(
                    commit_id=by_sha["b" * 40].id,
                    file_path="backend/app/service.py",
                    additions=300,
                    deletions=100,
                    is_generated=False,
                    is_excluded=False,
                ),
                CommitFile(
                    commit_id=by_sha["b" * 40].id,
                    file_path="Dockerfile",
                    additions=100,
                    deletions=100,
                    is_generated=False,
                    is_excluded=False,
                ),
            ]
        )
        await session.commit()

    headers = seeded_users["viewer"]
    resp = await api_client.get(
        "/api/v1/analytics/files",
        headers=headers,
        params={"from": "2026-11-26", "to": "2026-11-28"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["indexed_commits"] == 2
    assert body["total_commits"] == 2
    assert body["total_file_lines"] == 1500

    langs = {item["language"]: item for item in body["languages"]}
    assert "YAML" not in langs
    assert langs["Python"]["total_lines"] == 900
    assert langs["Python"]["commits"] == 2
    assert langs["Python"]["share_percent"] == 60.0
    assert langs["TypeScript"]["total_lines"] == 400
    assert langs["Docker"]["total_lines"] == 200

    assert len(body["hotspots"]) == 4
    assert body["hotspots"][0]["file_path"] == "backend/app/service.py"
    assert body["hotspots"][0]["project_id"] == ids["proj1"]
    assert body["hotspots"][0]["total_lines"] == 500
    assert body["hotspots"][0]["contributors"] == [
        {"developer_id": ids["dev1"], "total_lines": 500, "commits": 1}
    ]

    dirs = {(d["project_id"], d["directory"]): d for d in body["directories"]}
    assert dirs[(ids["proj1"], "backend/app")]["total_lines"] == 500
    assert dirs[(ids["proj1"], "backend/app")]["active_developers"] == 1
    assert dirs[(ids["proj1"], "backend/app")]["contributors"] == [
        {"developer_id": ids["dev1"], "total_lines": 500, "commits": 1}
    ]
    assert dirs[(ids["proj2"], "/")]["total_lines"] == 200
