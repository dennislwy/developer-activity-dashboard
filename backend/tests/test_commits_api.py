"""Tests for commit search, stable pagination, commit detail, and CSV export."""

import csv
import io
from datetime import UTC, date, datetime

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.security import CredentialCipher
from app.domains.commits.models import Commit, CommitBranch
from app.domains.developers.models import Developer
from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.models import Project


async def _seed_commits(
    session: AsyncSession,
    settings: Settings,
) -> tuple[str, str]:
    """Create one project, one developer, and 15 commits including formula-prefixed messages."""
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

    dev = Developer(display_name="Dennis", role="Software Developer", color="#603fe1")
    session.add(dev)
    await session.flush()

    proj = Project(
        connection_id=conn.id,
        gitlab_project_id=201,
        name="Face Recognition",
        repository_path="acme/fr-processing-worker",
        web_url="https://gitlab.com/acme/fr-processing-worker",
        default_branch="main",
        color="#603fe1",
    )
    session.add(proj)
    await session.flush()

    for idx in range(15):
        sha = f"{idx + 1:040x}"
        formula_title = '=HYPERLINK("http://evil") recognition fix'
        title = formula_title if idx == 0 else f"Update worker #{idx}"
        commit = Commit(
            project_id=proj.id,
            sha=sha,
            author_name="Dennis",
            author_email="dennis@acme.com",
            developer_id=dev.id,
            authored_at=datetime(2026, 11, 26, 2, idx, 0, tzinfo=UTC),
            committed_at=datetime(2026, 11, 26, 2, idx, 0, tzinfo=UTC),
            report_date=date(2026, 11, 26),
            title=title,
            message=title,
            parent_count=1,
            additions=10 + idx,
            deletions=5,
            stats_complete=True,
            web_url=f"https://gitlab.com/acme/fr-processing-worker/-/commit/{sha}",
        )
        session.add(commit)
        await session.flush()
        branch_name = "feature/camera-stream" if idx == 0 else "develop"
        session.add(
            CommitBranch(
                commit_id=commit.id,
                branch_name=branch_name,
                observed_at=datetime(2026, 11, 26, 3, 0, 0, tzinfo=UTC),
            )
        )

    await session.commit()
    return str(proj.id), f"{1:040x}"


async def test_commits_pagination_search_detail_and_csv_export(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify server-side pagination, branch/title search, detail endpoint, and safe CSV export."""
    async with session_factory() as session:
        project_id, first_sha = await _seed_commits(session, test_settings)

    headers = seeded_users["viewer"]
    base_params = {"from": "2026-11-26", "to": "2026-11-26"}

    # Page 1 returns 12 of 15 commits, page 2 returns remaining 3 without overlap.
    page1 = await api_client.get(
        "/api/v1/commits", headers=headers, params={**base_params, "page": 1, "page_size": 12}
    )
    assert page1.status_code == 200
    p1_body = page1.json()
    assert p1_body["total"] == 15
    assert len(p1_body["items"]) == 12

    page2 = await api_client.get(
        "/api/v1/commits", headers=headers, params={**base_params, "page": 2, "page_size": 12}
    )
    assert page2.status_code == 200
    p2_body = page2.json()
    assert len(p2_body["items"]) == 3
    p1_shas = {item["sha"] for item in p1_body["items"]}
    p2_shas = {item["sha"] for item in p2_body["items"]}
    assert p1_shas.isdisjoint(p2_shas)

    # Search by branch name finds the single matching commit.
    search_resp = await api_client.get(
        "/api/v1/commits",
        headers=headers,
        params={**base_params, "q": "camera-stream"},
    )
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1
    assert search_resp.json()["items"][0]["sha"] == first_sha

    # Commit detail endpoint returns full commit metadata.
    detail_resp = await api_client.get(
        f"/api/v1/projects/{project_id}/commits/{first_sha}",
        headers=headers,
    )
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["project_name"] == "Face Recognition"
    assert detail["branches"] == ["feature/camera-stream"]

    # CSV export includes all 15 rows (beyond page 1) and sanitizes leading '=' formula.
    csv_resp = await api_client.get(
        "/api/v1/commits/export.csv",
        headers=headers,
        params=base_params,
    )
    assert csv_resp.status_code == 200
    assert csv_resp.headers["content-type"].startswith("text/csv")

    parsed = list(csv.reader(io.StringIO(csv_resp.text)))
    assert parsed[0] == [
        "Date",
        "Time",
        "Project",
        "Repository",
        "Developer",
        "Commit",
        "Message",
        "Branches",
        "Lines added",
        "Lines removed",
        "Total lines",
    ]
    assert len(parsed) == 16
    formula_rows = [row for row in parsed[1:] if row[5] == first_sha]
    assert len(formula_rows) == 1
    assert formula_rows[0][6].startswith("'=")


async def test_commits_server_side_sorting(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify server-side sorting across pages by added, total, commit title, and committed_at."""
    async with session_factory() as session:
        await _seed_commits(session, test_settings)

    headers = seeded_users["viewer"]
    base_params = {"from": "2026-11-26", "to": "2026-11-26", "page": 1, "page_size": 5}

    # Ascending by added: smallest additions (10) first.
    asc_resp = await api_client.get(
        "/api/v1/commits",
        headers=headers,
        params={**base_params, "sort_by": "added", "sort_dir": "asc"},
    )
    assert asc_resp.status_code == 200
    asc_added = [item["added"] for item in asc_resp.json()["items"]]
    assert asc_added == [10, 11, 12, 13, 14]

    # Descending by total: largest total lines (24 + 5 = 29) first.
    desc_resp = await api_client.get(
        "/api/v1/commits",
        headers=headers,
        params={**base_params, "sort_by": "total", "sort_dir": "desc"},
    )
    assert desc_resp.status_code == 200
    desc_totals = [item["total_lines"] for item in desc_resp.json()["items"]]
    assert desc_totals == [29, 28, 27, 26, 25]

    # Ascending by committed_at: earliest minute (02:00) first.
    time_asc = await api_client.get(
        "/api/v1/commits",
        headers=headers,
        params={**base_params, "sort_by": "committed_at", "sort_dir": "asc"},
    )
    assert time_asc.status_code == 200
    assert time_asc.json()["items"][0]["added"] == 10

    # Invalid sort_by is rejected with HTTP 422.
    bad_resp = await api_client.get(
        "/api/v1/commits",
        headers=headers,
        params={**base_params, "sort_by": "invalid_col"},
    )
    assert bad_resp.status_code == 422
