"""Tests for sync ingestion idempotency, identity aliases, job claiming, and watermarks."""

from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.security import CredentialCipher
from app.domains.commits.models import Commit, CommitBranch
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


async def test_sqlite_concurrent_writes_succeed_during_worker_gitlab_http_calls(
    tmp_path: object,
    test_settings: Settings,
) -> None:
    """Worker must never hold a SQLite write lock across GitLab HTTP requests."""
    import sqlite3
    import uuid
    from pathlib import Path

    from sqlalchemy import text

    from app.db.base import Base
    from app.db.session import create_engine_from_url, create_session_factory
    from app.domains.integrations.service import IntegrationService

    assert isinstance(tmp_path, Path)
    db_file = tmp_path / "concurrent_portainer.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    worker_engine = create_engine_from_url(db_url)
    api_engine = create_engine_from_url(db_url)
    try:
        async with worker_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        # Verify SQLite pragmas are tuned for concurrent API/worker access.
        async with api_engine.connect() as conn:
            busy_timeout = (await conn.execute(text("PRAGMA busy_timeout"))).scalar_one()
            journal_mode = (await conn.execute(text("PRAGMA journal_mode"))).scalar_one()
            assert int(busy_timeout) == 30000
            assert str(journal_mode).lower() == "wal"

        worker_factory = create_session_factory(worker_engine)
        async with worker_factory() as session:
            connection, project, _ = await _setup_project_and_developers(session, test_settings)

        probe_writes: list[str] = []

        def assert_db_unlocked(stage: str) -> None:
            """Insert a project row with timeout=0; fails immediately if any write lock is held."""
            raw = sqlite3.connect(str(db_file), timeout=0.0)
            try:
                raw.execute("PRAGMA busy_timeout=0")
                raw.execute(
                    "INSERT INTO projects "
                    "(id, connection_id, gitlab_project_id, name, repository_path, web_url, "
                    "default_branch, color, is_active, archived, marked_for_deletion, "
                    "file_exclusion_mode, created_at, updated_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, 'main', '#0284c7', 1, 0, 0, 'inherit', "
                    "'2026-12-16 00:00:00', '2026-12-16 00:00:00')",
                    (
                        uuid.uuid4().hex,
                        connection.id.hex,
                        5000 + len(probe_writes),
                        f"Probe {stage}",
                        f"acme/probe-{len(probe_writes)}",
                        f"https://gitlab.com/acme/probe-{len(probe_writes)}",
                    ),
                )
                raw.commit()
                probe_writes.append(stage)
            finally:
                raw.close()

        def handler(request: httpx.Request) -> httpx.Response:
            path = request.url.path
            if path.endswith("/groups"):
                return httpx.Response(
                    200,
                    json=[
                        {
                            "id": 42,
                            "name": "ACME",
                            "path": "acme",
                            "full_path": "acme",
                            "web_url": "https://gitlab.com/acme",
                        }
                    ],
                )
            if path.endswith("/projects"):
                # Must not be locked during metadata sync's project listing.
                assert_db_unlocked("metadata_list_projects")
                return httpx.Response(200, json=[])
            if path.endswith("/projects/900"):
                return httpx.Response(
                    200,
                    json={
                        "id": 900,
                        "name": "Face Recognition",
                        "path_with_namespace": "acme/fr-processing-worker",
                        "web_url": "https://gitlab.com/acme/fr-processing-worker",
                        "default_branch": "main",
                        "namespace": {"id": 42, "kind": "group"},
                    },
                )
            if path.endswith("/repository/branches"):
                return httpx.Response(200, json=[{"name": "main"}])
            if path.endswith("/repository/commits"):
                assert_db_unlocked("list_commits")
                return httpx.Response(
                    200,
                    json=[
                        {
                            "id": "a" * 40,
                            "title": "Commit 1",
                            "message": "Commit 1",
                            "author_name": "Dennis",
                            "author_email": "dennis@acme.com",
                            "authored_date": "2026-12-15T04:00:00Z",
                            "committed_date": "2026-12-15T04:00:00Z",
                            "parent_ids": ["0" * 40],
                            "stats": {"additions": 10, "deletions": 2},
                        },
                        {
                            "id": "b" * 40,
                            "title": "Commit 2",
                            "message": "Commit 2",
                            "author_name": "Dennis",
                            "author_email": "dennis@acme.com",
                            "authored_date": "2026-12-15T05:00:00Z",
                            "committed_date": "2026-12-15T05:00:00Z",
                            "parent_ids": ["a" * 40],
                            "stats": {"additions": 15, "deletions": 3},
                        },
                    ],
                )
            if path.endswith("/diff"):
                assert_db_unlocked(f"commit_diff_{path.split('/')[-2][:4]}")
                return httpx.Response(
                    200,
                    json=[
                        {
                            "old_path": "app.py",
                            "new_path": "app.py",
                            "diff": "@@ -1 +1,2 @@\n+print('ok')\n",
                        }
                    ],
                )
            if path.endswith("/refs"):
                assert_db_unlocked(f"commit_refs_{path.split('/')[-2][:4]}")
                return httpx.Response(200, json=[{"type": "branch", "name": "main"}])
            return httpx.Response(404, json={"message": "not found"})

        transport = httpx.MockTransport(handler)
        client_factory = lambda conn, token, cfg: GitLabClient(  # noqa: E731
            base_url=conn.base_url,
            access_token=token,
            backoff_base_seconds=0.0,
            transport=transport,
        )

        # 1. Metadata sync must leave DB unlocked during /projects HTTP request.
        async with worker_factory() as session:
            int_service = IntegrationService(session, test_settings, client_factory=client_factory)
            await int_service.sync_connection_metadata(connection.id)

        # 2. Commit sync must leave DB unlocked during per-commit /diff and /refs HTTP requests.
        async with worker_factory() as session:
            sync_service = SyncService(session, test_settings, client_factory=client_factory)
            batch = await sync_service.enqueue_runs(
                SyncRunCreateRequest(project_ids=[project.id], trigger="manual")
            )
            result = await sync_service.execute_run(batch.runs[0].id, worker_id="w-concurrent")
            assert result is not None
            assert result.status == "succeeded"
            assert result.commits_imported == 2

        assert "metadata_list_projects" in probe_writes
        assert "list_commits" in probe_writes
        assert any(stage.startswith("commit_diff_") for stage in probe_writes)
        assert not any(stage.startswith("commit_refs_") for stage in probe_writes)

        async with worker_factory() as session:
            branch_rows = list((await session.execute(select(CommitBranch))).scalars().all())
            assert len(branch_rows) == 2
            assert {row.branch_name for row in branch_rows} == {"main"}
    finally:
        await api_engine.dispose()
        await worker_engine.dispose()


async def test_sync_queue_prioritizes_manual_and_preempts_mid_batch(
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
) -> None:
    """Manual runs jump ahead of queued backfill/scheduled runs and preempt mid-batch."""
    async with session_factory() as session:
        conn, proj_a, _ = await _setup_project_and_developers(session, test_settings)
        proj_repo = ProjectRepository(session)
        proj_b = await proj_repo.create(
            connection_id=conn.id,
            gitlab_project_id=901,
            name="Service B",
            repository_path="acme/service-b",
            description=None,
            web_url="https://gitlab.com/acme/service-b",
            default_branch="main",
            color="#3572a5",
            is_active=True,
        )
        proj_c = await proj_repo.create(
            connection_id=conn.id,
            gitlab_project_id=902,
            name="Service C",
            repository_path="acme/service-c",
            description=None,
            web_url="https://gitlab.com/acme/service-c",
            default_branch="main",
            color="#0e6746",
            is_active=True,
        )
        proj_d = await proj_repo.create(
            connection_id=conn.id,
            gitlab_project_id=903,
            name="Service D",
            repository_path="acme/service-d",
            description=None,
            web_url="https://gitlab.com/acme/service-d",
            default_branch="main",
            color="#b86b00",
            is_active=True,
        )
        await session.commit()

        # 1. Static queue ordering: manual -> backfill -> scheduled, FIFO within each tier.
        repo = SyncRepository(session)
        base_time = datetime(2026, 12, 16, 6, 0, tzinfo=UTC)
        sched_old = await repo.create_run(
            project_id=proj_a.id,
            trigger="scheduled",
            window_from=base_time - timedelta(days=1),
            window_to=base_time,
        )
        sched_old.requested_at = base_time
        backfill_mid = await repo.create_run(
            project_id=proj_b.id,
            trigger="backfill",
            window_from=base_time - timedelta(days=1),
            window_to=base_time,
        )
        backfill_mid.requested_at = base_time + timedelta(seconds=10)
        manual_first = await repo.create_run(
            project_id=proj_c.id,
            trigger="manual",
            window_from=base_time - timedelta(days=1),
            window_to=base_time,
        )
        manual_first.requested_at = base_time + timedelta(seconds=20)
        manual_second = await repo.create_run(
            project_id=proj_d.id,
            trigger="manual",
            window_from=base_time - timedelta(days=1),
            window_to=base_time,
        )
        manual_second.requested_at = base_time + timedelta(seconds=30)
        await session.commit()

        ordered_ids = await repo.list_queued_run_ids(limit=10)
        assert ordered_ids == [
            manual_first.id,
            manual_second.id,
            backfill_mid.id,
            sched_old.id,
        ]
        assert await repo.list_queued_run_ids(limit=10, exclude_ids={manual_first.id}) == [
            manual_second.id,
            backfill_mid.id,
            sched_old.id,
        ]

        # Clear initial test rows before verifying mid-batch preemption.
        for run in (sched_old, backfill_mid, manual_first, manual_second):
            await session.delete(run)
        await session.commit()

    # 2. Mid-batch preemption: enqueue 3 scheduled runs (A, B, C). While A is running,
    #    enqueue a manual run for D; D must execute second before B and C.
    executed_project_ids: list[int] = []
    manual_enqueued = False

    # Inject a manual SyncRun into the DB mid-batch when project A runs.
    class PreemptionTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            nonlocal manual_enqueued
            path = request.url.path
            parts = path.split("/")
            # /api/v4/projects/{gitlab_project_id}/repository/commits
            if "/projects/" in path and path.endswith("/repository/commits"):
                proj_idx = parts.index("projects") + 1
                gitlab_project_id = int(parts[proj_idx])
                executed_project_ids.append(gitlab_project_id)
                if gitlab_project_id == 900 and not manual_enqueued:
                    manual_enqueued = True
                    async with session_factory() as trigger_session:
                        trigger_service = SyncService(
                            trigger_session,
                            test_settings,
                            client_factory=client_factory,
                        )
                        await trigger_service.enqueue_runs(
                            SyncRunCreateRequest(project_ids=[proj_d.id], trigger="manual")
                        )
                return httpx.Response(200, json=[])
            if path.endswith("/repository/branches"):
                return httpx.Response(200, json=[{"name": "main"}])
            return httpx.Response(404)

    transport = PreemptionTransport()
    client_factory = lambda connection, token, cfg: GitLabClient(  # noqa: E731
        base_url=connection.base_url,
        access_token=token,
        backoff_base_seconds=0.0,
        transport=transport,
    )

    async with session_factory() as session:
        repo = SyncRepository(session)
        t0 = datetime(2026, 12, 16, 6, 30, tzinfo=UTC)
        for idx, proj in enumerate((proj_a, proj_b, proj_c)):
            queued = await repo.create_run(
                project_id=proj.id,
                trigger="scheduled",
                window_from=t0 - timedelta(days=1),
                window_to=t0,
            )
            queued.requested_at = t0 + timedelta(seconds=idx)
        await session.commit()

        sync_service = SyncService(session, test_settings, client_factory=client_factory)
        results = await sync_service.process_queued_runs(worker_id="w-prio", limit=10)

    assert manual_enqueued is True
    assert len(results) == 4
    assert executed_project_ids == [900, 903, 901, 902]
    assert [r.trigger for r in results] == ["scheduled", "manual", "scheduled", "scheduled"]
