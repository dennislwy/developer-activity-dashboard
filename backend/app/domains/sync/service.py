"""Sync orchestration service shared by manual API triggers and the background worker."""

import logging
import uuid
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotFoundError, ValidationAppError
from app.core.logging import redact_secrets
from app.db.base import ensure_utc, utc_now
from app.domains.commits.exclusion_service import FileExclusionService
from app.domains.commits.file_exclusions import compute_effective_commit_stats
from app.domains.developers.repository import DeveloperRepository, normalize_email
from app.domains.integrations.gitlab.schemas import GitLabCommitData, GitLabCommitDiffFile
from app.domains.integrations.models import IntegrationConnection
from app.domains.integrations.service import GitLabClientFactory, IntegrationService
from app.domains.logs.service import SystemLogService
from app.domains.projects.models import Project
from app.domains.sync.models import SyncRun
from app.domains.sync.repository import SyncRepository
from app.domains.sync.schemas import (
    ProjectSyncStatusItem,
    SyncRunBatchResponse,
    SyncRunCreateRequest,
    SyncRunResponse,
    SyncStatusResponse,
)

logger = logging.getLogger(__name__)

_COMMIT_BATCH_SIZE = 20


@dataclass(slots=True)
class _PreparedCommitWrite:
    """In-memory commit payload fetched from GitLab before opening a DB write batch."""

    item: GitLabCommitData
    developer_id: uuid.UUID | None
    report_date: date
    already_indexed: bool
    diff_files: list[GitLabCommitDiffFile] | None
    excluded_flags: list[bool]
    effective_additions: int
    effective_deletions: int
    files_indexed: bool
    branches: list[str]


class SyncService:
    """Coordinates queueing, claiming, fetching, and idempotently ingesting GitLab commits."""

    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        client_factory: GitLabClientFactory | None = None,
    ) -> None:
        self._session = session
        self._settings = settings
        self._repo = SyncRepository(session)
        self._dev_repo = DeveloperRepository(session)
        self._integration_service = IntegrationService(
            session=session,
            settings=settings,
            client_factory=client_factory,
        )

    async def get_status(self) -> SyncStatusResponse:
        """Return sync health and latest run details for every active project."""
        rows = await self._repo.list_sync_status()
        return SyncStatusResponse(
            items=[
                ProjectSyncStatusItem(
                    project_id=project.id,
                    project_name=project.name,
                    repository_path=project.repository_path,
                    last_success_at=state.last_success_at if state else None,
                    watermark_at=state.watermark_at if state else None,
                    latest_run_id=latest_run.id if latest_run else None,
                    latest_run_status=latest_run.status if latest_run else None,
                    latest_run_finished_at=latest_run.finished_at if latest_run else None,
                    latest_error=latest_run.error_message if latest_run else None,
                )
                for project, state, latest_run in rows
            ]
        )

    async def get_run(self, run_id: uuid.UUID) -> SyncRunResponse:
        """Fetch a single SyncRun status record."""
        run = await self._repo.get_run(run_id)
        if run is None:
            raise NotFoundError(f"Sync run {run_id} not found")
        return SyncRunResponse.model_validate(run)

    async def enqueue_runs(self, payload: SyncRunCreateRequest) -> SyncRunBatchResponse:
        """Enqueue sync runs for requested projects (or all active projects)."""
        if (
            payload.window_from is not None
            and payload.window_to is not None
            and ensure_utc(payload.window_from) > ensure_utc(payload.window_to)
        ):
            raise ValidationAppError("window_from must be on or before window_to")

        stmt = select(Project).where(Project.is_active.is_(True))
        if payload.project_ids is not None:
            if not payload.project_ids:
                return SyncRunBatchResponse(runs=[])
            stmt = stmt.where(Project.id.in_(payload.project_ids))
        projects = list((await self._session.execute(stmt)).scalars().all())

        if payload.project_ids is not None and len(projects) != len(set(payload.project_ids)):
            found_ids = {p.id for p in projects}
            missing = [str(pid) for pid in payload.project_ids if pid not in found_ids]
            raise NotFoundError(f"Active projects not found: {', '.join(missing)}")

        now = utc_now()
        runs: list[SyncRun] = []
        for project in projects:
            state = await self._repo.get_or_create_sync_state(project.id)
            window_to = ensure_utc(payload.window_to) if payload.window_to else now
            if payload.window_from is not None:
                window_from = ensure_utc(payload.window_from)
            elif payload.trigger == "backfill" or state.watermark_at is None:
                window_from = window_to - timedelta(days=self._settings.sync_initial_backfill_days)
            else:
                window_from = state.watermark_at - timedelta(
                    seconds=self._settings.sync_overlap_seconds
                )

            run = await self._repo.create_run(
                project_id=project.id,
                trigger=payload.trigger,
                window_from=window_from,
                window_to=window_to,
            )
            runs.append(run)

        await self._session.commit()
        return SyncRunBatchResponse(runs=[SyncRunResponse.model_validate(run) for run in runs])

    async def enqueue_due_scheduled_runs(self) -> list[uuid.UUID]:
        """Enqueue incremental sync runs for active projects past their sync interval."""
        now = utc_now()
        cutoff = now - timedelta(seconds=self._settings.sync_interval_seconds)
        rows = await self._repo.list_sync_status()
        queued_ids: list[uuid.UUID] = []

        for project, state, _latest_run in rows:
            if await self._repo.has_open_run(project.id):
                continue
            if (
                state is not None
                and state.last_success_at is not None
                and state.last_success_at > cutoff
            ):
                continue

            if state is not None and state.watermark_at is not None:
                window_from = state.watermark_at - timedelta(
                    seconds=self._settings.sync_overlap_seconds
                )
            else:
                window_from = now - timedelta(days=self._settings.sync_initial_backfill_days)

            run = await self._repo.create_run(
                project_id=project.id,
                trigger="scheduled",
                window_from=window_from,
                window_to=now,
            )
            queued_ids.append(run.id)

        if queued_ids:
            await self._session.commit()
        return queued_ids

    async def execute_run(self, run_id: uuid.UUID, *, worker_id: str) -> SyncRunResponse | None:
        """Claim and execute a queued sync run end-to-end.

        Watermarks advance only when the entire requested window succeeds without error.
        """
        claimed = await self._repo.claim_run(run_id, worker_id=worker_id)
        if not claimed:
            return None

        run = await self._repo.get_run(run_id)
        assert run is not None

        try:
            project = (
                await self._session.execute(select(Project).where(Project.id == run.project_id))
            ).scalar_one_or_none()
            if project is None:
                raise NotFoundError(f"Project {run.project_id} not found")

            connection = (
                await self._session.execute(
                    select(IntegrationConnection).where(
                        IntegrationConnection.id == project.connection_id
                    )
                )
            ).scalar_one_or_none()
            if connection is None or not connection.is_active:
                raise NotFoundError(
                    f"Active integration connection {project.connection_id} not found"
                )

            client = self._integration_service.build_client_for_connection(connection)
            # Best-effort refresh of GitLab-owned metadata so moved/renamed repos stay current.
            project_changed = False
            project_moved = False
            try:
                remote_meta = await client.get_project(project.gitlab_project_id)
                if remote_meta is not None:
                    project_changed, project_moved = (
                        self._integration_service.apply_remote_project_metadata(
                            project, remote_meta
                        )
                    )
            except Exception as meta_exc:
                logger.warning(
                    "Project metadata refresh skipped for GitLab project %d: %s",
                    project.gitlab_project_id,
                    redact_secrets(str(meta_exc)),
                )

            exclusion_service = FileExclusionService(self._session)
            if project_moved:
                await self._session.flush()
                await exclusion_service.recalculate_commits(
                    project_id=project.id,
                    commit_transaction=False,
                )
            if project_changed or project_moved:
                # Commit metadata changes before network-bound commit listing so SQLite
                # write locks are never held across GitLab HTTP calls.
                await self._session.commit()

            commits = await client.list_commits(
                project.gitlab_project_id,
                since=run.window_from,
                until=run.window_to,
                all_refs=self._settings.gitlab_sync_all_refs,
                ref_name=None if self._settings.gitlab_sync_all_refs else project.default_branch,
                default_branch=project.default_branch,
            )

            email_map = await self._dev_repo.get_email_map()
            project_matcher = await exclusion_service.build_matcher_for_project(project)
            indexed_shas = await self._repo.list_indexed_commit_shas(
                project.id, [c.sha for c in commits]
            )
            tz = self._settings.timezone
            imported = 0
            updated = 0
            unmapped = 0

            # Fetch diff/branch payloads per batch BEFORE writing to the database so SQLite
            # write locks stay brief (milliseconds) and are never held across GitLab HTTP calls.
            for batch_start in range(0, len(commits), _COMMIT_BATCH_SIZE):
                batch = commits[batch_start : batch_start + _COMMIT_BATCH_SIZE]
                prepared_batch: list[_PreparedCommitWrite] = []
                for item in batch:
                    normalized_email = normalize_email(item.author_email)
                    developer_id = email_map.get(normalized_email)
                    if developer_id is None:
                        unmapped += 1

                    report_date = ensure_utc(item.committed_at).astimezone(tz).date()
                    already_indexed = item.sha in indexed_shas
                    diff_files: list[GitLabCommitDiffFile] | None = None
                    excluded_flags: list[bool] = []
                    effective_additions = item.additions
                    effective_deletions = item.deletions
                    files_indexed = already_indexed

                    should_fetch_diff = (
                        not already_indexed
                        and self._settings.gitlab_collect_file_diffs
                        and not (self._settings.exclude_merge_commits and item.parent_count > 1)
                    )
                    if should_fetch_diff:
                        try:
                            diff_files = await client.list_commit_diffs(
                                project.gitlab_project_id,
                                item.sha,
                            )
                            (
                                effective_additions,
                                effective_deletions,
                                excluded_flags,
                            ) = compute_effective_commit_stats(
                                diff_files,
                                raw_additions=item.additions,
                                raw_deletions=item.deletions,
                                matcher=project_matcher,
                            )
                            files_indexed = True
                        except Exception as diff_exc:
                            logger.warning(
                                "Commit diff lookup failed for commit %s: %s",
                                item.sha[:12],
                                redact_secrets(str(diff_exc)),
                            )
                            diff_files = None
                            files_indexed = False

                    branches: list[str] = []
                    if self._settings.gitlab_collect_branch_refs:
                        if self._settings.gitlab_sync_all_refs and item.branches:
                            branches = list(item.branches)
                        else:
                            try:
                                branches = await client.list_commit_branches(
                                    project.gitlab_project_id,
                                    item.sha,
                                )
                            except Exception as branch_exc:
                                logger.warning(
                                    "Branch lookup failed for commit %s: %s",
                                    item.sha[:12],
                                    redact_secrets(str(branch_exc)),
                                )
                                branches = []

                    prepared_batch.append(
                        _PreparedCommitWrite(
                            item=item,
                            developer_id=developer_id,
                            report_date=report_date,
                            already_indexed=already_indexed,
                            diff_files=diff_files,
                            excluded_flags=excluded_flags,
                            effective_additions=effective_additions,
                            effective_deletions=effective_deletions,
                            files_indexed=files_indexed,
                            branches=branches,
                        )
                    )

                for prepared in prepared_batch:
                    item = prepared.item
                    commit_id, was_inserted = await self._repo.upsert_commit(
                        project_id=project.id,
                        sha=item.sha,
                        author_name=item.author_name,
                        author_email=item.author_email,
                        developer_id=prepared.developer_id,
                        authored_at=item.authored_at,
                        committed_at=item.committed_at,
                        report_date=prepared.report_date,
                        title=item.title,
                        message=item.message,
                        parent_count=item.parent_count,
                        additions=prepared.effective_additions,
                        deletions=prepared.effective_deletions,
                        raw_additions=item.additions,
                        raw_deletions=item.deletions,
                        files_indexed=prepared.files_indexed,
                        preserve_effective_stats=prepared.already_indexed,
                        web_url=item.web_url or f"{project.web_url}/-/commit/{item.sha}",
                    )
                    if was_inserted:
                        imported += 1
                    else:
                        updated += 1

                    if prepared.diff_files is not None:
                        await self._repo.replace_commit_files(
                            commit_id=commit_id,
                            files=prepared.diff_files,
                            excluded_flags=prepared.excluded_flags,
                        )
                        indexed_shas.add(item.sha)

                    if prepared.branches:
                        await self._repo.upsert_commit_branches(
                            commit_id=commit_id,
                            branch_names=prepared.branches,
                            observed_at=utc_now(),
                        )

                await self._session.commit()

            finished_at = utc_now()
            watermark = run.window_to or finished_at
            await self._repo.update_sync_state_success(
                project.id,
                completed_at=finished_at,
                watermark_at=watermark,
            )

            refreshed_run = await self._repo.get_run(run_id)
            assert refreshed_run is not None
            refreshed_run.status = "succeeded"
            refreshed_run.finished_at = finished_at
            refreshed_run.commits_imported = imported
            refreshed_run.commits_updated = updated
            refreshed_run.commits_unmapped = unmapped
            refreshed_run.error_message = None
            await self._session.commit()
            return SyncRunResponse.model_validate(refreshed_run)

        except Exception as exc:
            await self._session.rollback()
            sanitized_error = redact_secrets(str(exc))
            logger.exception("Sync run %s failed: %s", run_id, sanitized_error)

            failed_run = await self._repo.get_run(run_id)
            if failed_run is not None:
                failed_run.status = "failed"
                failed_run.finished_at = utc_now()
                failed_run.error_message = sanitized_error
                await SystemLogService(self._session, self._settings).record(
                    level="ERROR",
                    category="sync",
                    event="sync.run.failed",
                    source="worker",
                    actor_label="worker",
                    message=(
                        f"Sync run failed for project {failed_run.project_id}: {sanitized_error}"
                    ),
                    details={
                        "run_id": str(run_id),
                        "project_id": str(failed_run.project_id),
                    },
                    commit=False,
                )
                await self._session.commit()
                return SyncRunResponse.model_validate(failed_run)
            return None

    async def process_queued_runs(
        self, *, worker_id: str, limit: int = 20
    ) -> list[SyncRunResponse]:
        """Claim and process queued sync runs, re-querying for higher-priority runs between jobs."""
        completed: list[SyncRunResponse] = []
        skipped_ids: set[uuid.UUID] = set()
        for _ in range(limit):
            candidate_ids = await self._repo.list_queued_run_ids(
                limit=limit,
                exclude_ids=skipped_ids,
            )
            if not candidate_ids:
                break

            claimed_any = False
            for run_id in candidate_ids:
                result = await self.execute_run(run_id, worker_id=worker_id)
                if result is not None:
                    completed.append(result)
                    claimed_any = True
                    break
                skipped_ids.add(run_id)

            if not claimed_any:
                break
        return completed

    async def sync_all_active_connections_metadata(self) -> int:
        """Refresh GitLab groups and tracked project metadata for active GitLab connections."""
        stmt = select(IntegrationConnection).where(
            IntegrationConnection.provider == "gitlab",
            IntegrationConnection.is_active.is_(True),
        )
        connections = list((await self._session.execute(stmt)).scalars().all())
        synced = 0
        for connection in connections:
            try:
                result = await self._integration_service.sync_connection_metadata(connection.id)
                synced += 1
                logger.info(
                    "Synced GitLab metadata for '%s': %d group(s), %d updated, %d moved",
                    connection.name,
                    result.groups_synced,
                    result.projects_updated,
                    result.projects_moved,
                )
            except Exception as exc:
                await self._session.rollback()
                sanitized_error = redact_secrets(str(exc))
                logger.warning(
                    "Metadata sync failed for GitLab connection '%s': %s",
                    connection.name,
                    sanitized_error,
                )
                try:
                    await SystemLogService(self._session, self._settings).record(
                        level="WARNING",
                        category="sync",
                        event="sync.metadata.failed",
                        source="worker",
                        actor_label="worker",
                        message=(
                            f"Metadata sync failed for GitLab connection '{connection.name}': "
                            f"{sanitized_error}"
                        ),
                        details={
                            "connection_id": str(connection.id),
                            "connection_name": connection.name,
                        },
                        commit=True,
                    )
                except Exception:
                    await self._session.rollback()
                    logger.debug("Failed to persist sync.metadata.failed system log", exc_info=True)
        return synced
