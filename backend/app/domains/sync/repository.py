"""Database repository for sync state, atomic run claiming, and commit upserts."""

import uuid
from collections.abc import Collection, Sequence
from datetime import date, datetime
from typing import Any, cast

from sqlalchemy import case, delete, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import dialect_upsert, utc_now
from app.domains.commits.models import Commit, CommitBranch, CommitFile
from app.domains.integrations.gitlab.schemas import GitLabCommitDiffFile
from app.domains.projects.models import Project
from app.domains.sync.models import ProjectSyncState, SyncRun


class SyncRepository:
    """Portable SQLite/PostgreSQL repository for sync state and commit ingestion."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_or_create_sync_state(self, project_id: uuid.UUID) -> ProjectSyncState:
        """Fetch or create the ProjectSyncState row for a project."""
        result = await self._session.execute(
            select(ProjectSyncState).where(ProjectSyncState.project_id == project_id)
        )
        state = result.scalar_one_or_none()
        if state is None:
            state = ProjectSyncState(project_id=project_id, updated_at=utc_now())
            self._session.add(state)
            await self._session.flush()
        return state

    async def create_run(
        self,
        *,
        project_id: uuid.UUID,
        trigger: str,
        window_from: datetime | None,
        window_to: datetime | None,
    ) -> SyncRun:
        """Enqueue a new SyncRun record in 'queued' state."""
        run = SyncRun(
            project_id=project_id,
            status="queued",
            trigger=trigger,
            requested_at=utc_now(),
            window_from=window_from,
            window_to=window_to,
        )
        self._session.add(run)
        await self._session.flush()
        return run

    async def get_run(self, run_id: uuid.UUID) -> SyncRun | None:
        """Fetch a SyncRun by primary key."""
        result = await self._session.execute(select(SyncRun).where(SyncRun.id == run_id))
        return result.scalar_one_or_none()

    async def has_open_run(self, project_id: uuid.UUID) -> bool:
        """Return True if the project already has a queued or running sync run."""
        stmt = (
            select(SyncRun.id)
            .where(
                SyncRun.project_id == project_id,
                SyncRun.status.in_(["queued", "running"]),
            )
            .limit(1)
        )
        return (await self._session.execute(stmt)).scalar_one_or_none() is not None

    async def has_running_run(self, project_id: uuid.UUID) -> bool:
        """Return True if another worker is actively syncing the project."""
        stmt = (
            select(SyncRun.id)
            .where(SyncRun.project_id == project_id, SyncRun.status == "running")
            .limit(1)
        )
        return (await self._session.execute(stmt)).scalar_one_or_none() is not None

    async def list_queued_run_ids(
        self,
        *,
        limit: int = 20,
        exclude_ids: Collection[uuid.UUID] | None = None,
    ) -> list[uuid.UUID]:
        """Return queued sync run IDs ordered by trigger priority then oldest-first."""
        trigger_priority = case(
            (SyncRun.trigger == "manual", 0),
            (SyncRun.trigger == "backfill", 1),
            else_=2,
        )
        stmt = select(SyncRun.id).where(SyncRun.status == "queued")
        if exclude_ids:
            stmt = stmt.where(SyncRun.id.notin_(exclude_ids))
        stmt = stmt.order_by(
            trigger_priority.asc(),
            SyncRun.requested_at.asc(),
            SyncRun.id.asc(),
        ).limit(limit)
        result = await self._session.execute(stmt)
        return [row[0] for row in result.all()]

    async def claim_run(self, run_id: uuid.UUID, worker_id: str) -> bool:
        """Atomically transition a queued run to 'running' using portable SQL.

        Avoids PostgreSQL-only row locks so SQLite and PostgreSQL share one claim path.
        """
        run = await self.get_run(run_id)
        if run is None or run.status != "queued":
            return False
        if await self.has_running_run(run.project_id):
            return False

        now = utc_now()
        stmt = (
            update(SyncRun)
            .where(SyncRun.id == run_id, SyncRun.status == "queued")
            .values(
                status="running",
                started_at=now,
                claimed_by=worker_id,
                attempt=SyncRun.attempt + 1,
            )
        )
        result = cast(CursorResult[Any], await self._session.execute(stmt))
        await self._session.commit()
        return int(result.rowcount or 0) == 1

    async def list_indexed_commit_shas(
        self,
        project_id: uuid.UUID,
        shas: Sequence[str],
    ) -> set[str]:
        """Return the subset of SHAs already stored with files_indexed=True for a project."""
        if not shas:
            return set()
        indexed: set[str] = set()
        chunk_size = 400
        sha_list = list(shas)
        for start in range(0, len(sha_list), chunk_size):
            chunk = sha_list[start : start + chunk_size]
            stmt = select(Commit.sha).where(
                Commit.project_id == project_id,
                Commit.sha.in_(chunk),
                Commit.files_indexed.is_(True),
            )
            indexed.update(row[0] for row in (await self._session.execute(stmt)).all())
        return indexed

    async def upsert_commit(
        self,
        *,
        project_id: uuid.UUID,
        sha: str,
        author_name: str,
        author_email: str,
        developer_id: uuid.UUID | None,
        authored_at: datetime,
        committed_at: datetime,
        report_date: date,
        title: str,
        message: str,
        parent_count: int,
        additions: int,
        deletions: int,
        web_url: str,
        raw_additions: int | None = None,
        raw_deletions: int | None = None,
        files_indexed: bool = False,
        preserve_effective_stats: bool = False,
    ) -> tuple[uuid.UUID, bool]:
        """Idempotently upsert a commit by (project_id, sha) on SQLite or PostgreSQL.

        When ``preserve_effective_stats`` is True for an already-indexed commit, metadata and
        raw line statistics are updated without overwriting the filtered effective counts.

        Returns:
            Tuple of (commit_id, was_inserted).
        """
        existing_stmt = select(Commit.id).where(Commit.project_id == project_id, Commit.sha == sha)
        existing_id = (await self._session.execute(existing_stmt)).scalar_one_or_none()
        now = utc_now()
        commit_id = existing_id or uuid.uuid4()
        resolved_raw_add = additions if raw_additions is None else raw_additions
        resolved_raw_del = deletions if raw_deletions is None else raw_deletions

        bind = self._session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else "sqlite"
        insert_stmt = dialect_upsert(dialect_name, Commit.__table__).values(
            id=commit_id,
            project_id=project_id,
            sha=sha,
            author_name=author_name,
            author_email=author_email,
            developer_id=developer_id,
            authored_at=authored_at,
            committed_at=committed_at,
            report_date=report_date,
            title=title,
            message=message,
            parent_count=parent_count,
            additions=additions,
            deletions=deletions,
            raw_additions=resolved_raw_add,
            raw_deletions=resolved_raw_del,
            files_indexed=files_indexed,
            stats_complete=True,
            web_url=web_url,
            created_at=now,
            updated_at=now,
        )
        update_values: dict[str, Any] = {
            "author_name": author_name,
            "author_email": author_email,
            "developer_id": developer_id,
            "authored_at": authored_at,
            "committed_at": committed_at,
            "report_date": report_date,
            "title": title,
            "message": message,
            "parent_count": parent_count,
            "raw_additions": resolved_raw_add,
            "raw_deletions": resolved_raw_del,
            "stats_complete": True,
            "web_url": web_url,
            "updated_at": now,
        }
        if not preserve_effective_stats:
            update_values["additions"] = additions
            update_values["deletions"] = deletions
            update_values["files_indexed"] = files_indexed

        upsert = insert_stmt.on_conflict_do_update(
            index_elements=["project_id", "sha"],
            set_=update_values,
        )
        await self._session.execute(upsert)
        if existing_id is None:
            resolved_id = (await self._session.execute(existing_stmt)).scalar_one()
            return resolved_id, True
        return existing_id, False

    async def replace_commit_files(
        self,
        *,
        commit_id: uuid.UUID,
        files: Sequence[GitLabCommitDiffFile],
        excluded_flags: Sequence[bool],
    ) -> None:
        """Replace stored per-file line stats for a commit idempotently."""
        await self._session.execute(delete(CommitFile).where(CommitFile.commit_id == commit_id))
        if not files:
            return
        bind = self._session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else "sqlite"
        for file_item, is_excluded in zip(files, excluded_flags, strict=True):
            insert_stmt = dialect_upsert(dialect_name, CommitFile.__table__).values(
                commit_id=commit_id,
                file_path=file_item.file_path,
                old_path=file_item.old_path,
                additions=file_item.additions,
                deletions=file_item.deletions,
                is_generated=file_item.is_generated,
                is_excluded=is_excluded,
                too_large=file_item.too_large,
            )
            upsert = insert_stmt.on_conflict_do_update(
                index_elements=["commit_id", "file_path"],
                set_={
                    "old_path": file_item.old_path,
                    "additions": file_item.additions,
                    "deletions": file_item.deletions,
                    "is_generated": file_item.is_generated,
                    "is_excluded": is_excluded,
                    "too_large": file_item.too_large,
                },
            )
            await self._session.execute(upsert)

    async def upsert_commit_branches(
        self,
        *,
        commit_id: uuid.UUID,
        branch_names: list[str],
        observed_at: datetime,
    ) -> None:
        """Record observed branch memberships for a commit without creating duplicates."""
        if not branch_names:
            return
        bind = self._session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else "sqlite"
        for branch_name in branch_names:
            cleaned = branch_name.strip()
            if not cleaned:
                continue
            insert_stmt = dialect_upsert(dialect_name, CommitBranch.__table__).values(
                commit_id=commit_id,
                branch_name=cleaned,
                observed_at=observed_at,
            )
            upsert = insert_stmt.on_conflict_do_update(
                index_elements=["commit_id", "branch_name"],
                set_={"observed_at": observed_at},
            )
            await self._session.execute(upsert)

    async def update_sync_state_success(
        self,
        project_id: uuid.UUID,
        *,
        completed_at: datetime,
        watermark_at: datetime,
    ) -> None:
        """Advance last_success_at and watermark_at monotonically after full window success."""
        state = await self.get_or_create_sync_state(project_id)
        state.last_success_at = completed_at
        if state.watermark_at is None or watermark_at > state.watermark_at:
            state.watermark_at = watermark_at
        state.updated_at = completed_at

    async def list_sync_status(
        self,
    ) -> list[tuple[Project, ProjectSyncState | None, SyncRun | None]]:
        """Return active projects alongside their sync state and latest sync run."""
        projects = list(
            (
                await self._session.execute(
                    select(Project).where(Project.is_active.is_(True)).order_by(Project.name.asc())
                )
            )
            .scalars()
            .all()
        )
        items: list[tuple[Project, ProjectSyncState | None, SyncRun | None]] = []
        for project in projects:
            state = (
                await self._session.execute(
                    select(ProjectSyncState).where(ProjectSyncState.project_id == project.id)
                )
            ).scalar_one_or_none()
            latest_run = (
                await self._session.execute(
                    select(SyncRun)
                    .where(SyncRun.project_id == project.id)
                    .order_by(SyncRun.requested_at.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            items.append((project, state, latest_run))
        return items
