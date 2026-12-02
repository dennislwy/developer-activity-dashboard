"""Tests for admin-only DELETE endpoints on developers, projects, and GitLab connections."""

from datetime import UTC, date, datetime

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.domains.commits.models import Commit


async def test_delete_endpoints_enforce_admin_rbac_and_safety_guards(
    api_client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify RBAC, conflict guards, force-unlink on developer delete, and project cascade."""
    admin = seeded_users["admin"]
    viewer = seeded_users["viewer"]

    # Create connection, project, and developer via API.
    conn_resp = await api_client.post(
        "/api/v1/integrations/gitlab",
        headers=admin,
        json={
            "name": "Temp GitLab",
            "base_url": "https://gitlab.temp.local",
            "access_token": "glpat-temp-secret",
        },
    )
    assert conn_resp.status_code == 201
    conn_id = conn_resp.json()["id"]

    proj_resp = await api_client.post(
        "/api/v1/projects",
        headers=admin,
        json={
            "connection_id": conn_id,
            "gitlab_project_id": 777,
            "name": "Temp Project",
            "repository_path": "gsftech/temp-project",
            "web_url": "https://gitlab.temp.local/gsftech/temp-project",
            "default_branch": "main",
            "color": "#603fe1",
        },
    )
    assert proj_resp.status_code == 201
    proj_id = proj_resp.json()["id"]

    dev_resp = await api_client.post(
        "/api/v1/developers",
        headers=admin,
        json={
            "display_name": "Temp Dev",
            "role": "Software Developer",
            "color": "#159b89",
            "emails": ["temp.dev@gsfcorp.com"],
        },
    )
    assert dev_resp.status_code == 201
    dev_id = dev_resp.json()["id"]

    # Viewer cannot call any DELETE endpoint.
    assert (
        await api_client.delete(f"/api/v1/developers/{dev_id}", headers=viewer)
    ).status_code == 403
    assert (
        await api_client.delete(f"/api/v1/projects/{proj_id}", headers=viewer)
    ).status_code == 403
    assert (
        await api_client.delete(f"/api/v1/integrations/gitlab/{conn_id}", headers=viewer)
    ).status_code == 403

    # Seed one commit linked to both dev_id and proj_id.
    import uuid

    async with session_factory() as session:
        session.add(
            Commit(
                project_id=uuid.UUID(proj_id),
                sha="f" * 40,
                author_name="Temp Dev",
                author_email="temp.dev@gsfcorp.com",
                developer_id=uuid.UUID(dev_id),
                authored_at=datetime(2026, 11, 26, 6, 0, tzinfo=UTC),
                committed_at=datetime(2026, 11, 26, 6, 0, tzinfo=UTC),
                report_date=date(2026, 11, 26),
                title="Linked commit",
                message="Linked commit",
                parent_count=1,
                additions=10,
                deletions=2,
                stats_complete=True,
                web_url="https://gitlab.temp.local/commit/f",
            )
        )
        await session.commit()

    # Deleting developer with linked commits fails with 409 unless force=true.
    blocked_dev = await api_client.delete(f"/api/v1/developers/{dev_id}", headers=admin)
    assert blocked_dev.status_code == 409
    assert blocked_dev.json()["error"]["code"] == "developer_has_commits"

    forced_dev = await api_client.delete(
        f"/api/v1/developers/{dev_id}",
        headers=admin,
        params={"force": "true"},
    )
    assert forced_dev.status_code == 204
    assert (
        await api_client.delete(f"/api/v1/developers/{dev_id}", headers=admin)
    ).status_code == 404

    # Commit still exists with developer_id unlinked to NULL.
    async with session_factory() as session:
        commit = (await session.execute(select(Commit))).scalar_one()
        assert commit.developer_id is None

    # Deleting GitLab connection fails with 409 while project still references it.
    blocked_conn = await api_client.delete(f"/api/v1/integrations/gitlab/{conn_id}", headers=admin)
    assert blocked_conn.status_code == 409
    assert blocked_conn.json()["error"]["code"] == "connection_in_use"

    # Deleting project cascades commits and succeeds with 204.
    del_proj = await api_client.delete(f"/api/v1/projects/{proj_id}", headers=admin)
    assert del_proj.status_code == 204
    assert (
        await api_client.delete(f"/api/v1/projects/{proj_id}", headers=admin)
    ).status_code == 404

    async with session_factory() as session:
        remaining_commits = (await session.execute(select(func.count(Commit.id)))).scalar_one()
        assert remaining_commits == 0

    # Now deleting the GitLab connection succeeds with 204.
    del_conn = await api_client.delete(f"/api/v1/integrations/gitlab/{conn_id}", headers=admin)
    assert del_conn.status_code == 204
    assert (
        await api_client.delete(f"/api/v1/integrations/gitlab/{conn_id}", headers=admin)
    ).status_code == 404
