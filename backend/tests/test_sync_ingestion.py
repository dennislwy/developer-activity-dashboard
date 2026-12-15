"""Tests for sync ingestion idempotency, identity aliases, job claiming, and watermarks."""

from datetime import UTC, datetime

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.security import CredentialCipher
from app.domains.commits.models import Commit
from app.domains.developers.schemas import DeveloperCreateRequest, DeveloperIdentityCreateRequest
from app.domains.developers.service import DeveloperService
from app.domains.integrations.gitlab.client import GitLabClient
from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.repository import ProjectRepository
from app.domains.sync.models import ProjectSyncState
from app.domains.sync.repository import SyncRepository
from app.domains.sync.schemas import SyncRunCreateRequest
from app.domains.sync.service import SyncService


async def _setup_project_and_developers(
    session: AsyncSession,
    settings: Settings,
) -> tuple[IntegrationConnection, object, object]:
    """Create a GitLab connection, one tracked project, and one developer with two aliases."""
    cipher = CredentialCipher(settings)
    conn = IntegrationConnection(
        provider="gitlab",
        name="ACME GitLab",
        base_url="https://gitlab.example.com",
        encrypted_credential=cipher.encrypt("glpat-sync-test"),
        status="connected",
        is_active=True,
    )
    session.add(conn)
    await session.flush()

    proj_repo = ProjectRepository(session)
    project = await proj_repo.create(
        connection_id=conn.id,
        gitlab_project_id=900,
        name="Face Recognition",
        repository_path="acme/fr-processing-worker",
        description=None,
        web_url="https://gitlab.com/acme/fr-processing-worker",
        default_branch="main",
        color="#603fe1",
        is_active=True,
    )
    await session.commit()

    dev_service = DeveloperService(session)
    dev = await dev_service.create_developer(
        DeveloperCreateRequest(
            display_name="Dennis",
            role="Software Developer",
            color="#603fe1",
            emails=["dennis@acme.com", "dennis.personal@gmail.com"],
        )
    )
    return conn, project, dev


async def test_sync_idempotency_alias_resolution_and_unmapped_remapping(
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
) -> None:
    """Repeated syncs must not duplicate commits; aliases resolve to one developer."""
    async with session_factory() as session:
        _, project, dev = await _setup_project_and_developers(session, test_settings)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/repository/branches"):
            return httpx.Response(200, json=[{"name": "develop"}])
        if request.url.path.endswith("/repository/commits"):
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "1" * 40,
                        "title": "Commit from work email",
                        "message": "Commit from work email",
                        "author_name": "Dennis",
                        "author_email": "  DENNIS@acme.COM ",
                        "authored_date": "2026-11-26T04:00:00Z",
                        "committed_date": "2026-11-26T04:00:00Z",
                        "parent_ids": ["0" * 40],
                        "stats": {"additions": 100, "deletions": 20},
                    },
                    {
                        "id": "2" * 40,
                        "title": "Commit from personal alias",
                        "message": "Commit from personal alias",
                        "author_name": "Dennis L",
                        "author_email": "dennis.personal@gmail.com",
                        "authored_date": "2026-11-26T05:00:00Z",
                        "committed_date": "2026-11-26T05:00:00Z",
                        "parent_ids": ["1" * 40],
                        "stats": {"additions": 50, "deletions": 10},
                    },
                    {
                        "id": "3" * 40,
                        "title": "Commit from unknown author",
                        "message": "Commit from unknown author",
                        "author_name": "New Hire",
                        "author_email": "newhire@acme.com",
                        "authored_date": "2026-11-26T06:00:00Z",
                        "committed_date": "2026-11-26T06:00:00Z",
                        "parent_ids": ["2" * 40],
                        "stats": {"additions": 30, "deletions": 5},
                    },
                ],
            )
        if request.url.path.endswith("/refs"):
            return httpx.Response(200, json=[{"type": "branch", "name": "develop"}])
        return httpx.Response(404)

    def client_factory(
        connection: IntegrationConnection, token: str, settings: Settings
    ) -> GitLabClient:
        return GitLabClient(
            base_url=connection.base_url,
            access_token=token,
            backoff_base_seconds=0.0,
            transport=httpx.MockTransport(handler),
        )

    window_from = datetime(2026, 11, 25, 0, 0, tzinfo=UTC)
    window_to = datetime(2026, 11, 27, 0, 0, tzinfo=UTC)

    # First sync imports 3 commits (2 mapped to Dennis, 1 unmapped).
    async with session_factory() as session:
        sync_service = SyncService(session, test_settings, client_factory=client_factory)
        batch = await sync_service.enqueue_runs(
            SyncRunCreateRequest(
                project_ids=[project.id],
                window_from=window_from,
                window_to=window_to,
            )
        )
        run1 = await sync_service.execute_run(batch.runs[0].id, worker_id="worker-1")
        assert run1 is not None
        assert run1.status == "succeeded"
        assert run1.commits_imported == 3
        assert run1.commits_updated == 0
        assert run1.commits_unmapped == 1

    # Second overlapping sync must update instead of inflating commit counts.
    async with session_factory() as session:
        sync_service = SyncService(session, test_settings, client_factory=client_factory)
        batch2 = await sync_service.enqueue_runs(
            SyncRunCreateRequest(
                project_ids=[project.id],
                window_from=window_from,
                window_to=window_to,
            )
        )
        run2 = await sync_service.execute_run(batch2.runs[0].id, worker_id="worker-1")
        assert run2 is not None
        assert run2.status == "succeeded"
        assert run2.commits_imported == 0
        assert run2.commits_updated == 3

        total_commits = (await session.execute(select(func.count(Commit.id)))).scalar_one()
        assert total_commits == 3

        mapped_to_dennis = (
            await session.execute(
                select(func.count(Commit.id)).where(Commit.developer_id == dev.id)
            )
        ).scalar_one()
        assert mapped_to_dennis == 2

        # Unmapped author appears in queue, and adding alias retroactively maps historical commit.
        dev_service = DeveloperService(session)
        unmapped = await dev_service.list_unmapped_authors()
        assert len(unmapped.items) == 1
        assert unmapped.items[0].author_email == "newhire@acme.com"

        await dev_service.add_identity(
            dev.id,
            DeveloperIdentityCreateRequest(email="newhire@acme.com"),
        )
        mapped_after = (
            await session.execute(
                select(func.count(Commit.id)).where(Commit.developer_id == dev.id)
            )
        ).scalar_one()
        assert mapped_after == 3


async def test_failed_sync_does_not_advance_watermark_and_claim_is_exclusive(
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
) -> None:
    """A failed sync leaves watermark untouched, and only one worker can claim a queued run."""
    async with session_factory() as session:
        _, project, _ = await _setup_project_and_developers(session, test_settings)

    def failing_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(500)

    def failing_factory(
        connection: IntegrationConnection, token: str, settings: Settings
    ) -> GitLabClient:
        return GitLabClient(
            base_url=connection.base_url,
            access_token=token,
            max_retries=0,
            backoff_base_seconds=0.0,
            transport=httpx.MockTransport(failing_handler),
        )

    async with session_factory() as session:
        sync_service = SyncService(session, test_settings, client_factory=failing_factory)
        batch = await sync_service.enqueue_runs(SyncRunCreateRequest(project_ids=[project.id]))
        run_id = batch.runs[0].id

        # Second claim on an already claimed run must return False.
        repo = SyncRepository(session)
        assert await repo.claim_run(run_id, worker_id="worker-a") is True
        assert await repo.claim_run(run_id, worker_id="worker-b") is False

        # Reset to queued and run through SyncService to verify failure preserves watermark.
        run_obj = await repo.get_run(run_id)
        assert run_obj is not None
        run_obj.status = "queued"
        await session.commit()

        failed = await sync_service.execute_run(run_id, worker_id="worker-a")
        assert failed is not None
        assert failed.status == "failed"
        assert failed.error_message is not None

        state = (
            await session.execute(
                select(ProjectSyncState).where(ProjectSyncState.project_id == project.id)
            )
        ).scalar_one()
        assert state.watermark_at is None
        assert state.last_success_at is None
