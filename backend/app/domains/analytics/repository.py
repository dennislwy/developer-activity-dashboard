"""SQL GROUP BY aggregation repository for analytics endpoints."""

import uuid
from datetime import date, datetime
from typing import Any, Literal

from sqlalchemy import ColumnElement, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.commits.models import Commit, CommitFile
from app.domains.developers.models import Developer
from app.domains.projects.models import Project
from app.domains.sync.models import ProjectSyncState


class AnalyticsRepository:
    """Executes portable SQL aggregations over commits without loading raw rows."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def resolve_active_developer_ids(
        self, requested_ids: list[uuid.UUID] | None
    ) -> list[uuid.UUID]:
        """Return ordered active developer UUIDs filtered by requested_ids if given."""
        stmt = select(Developer.id).where(Developer.is_active.is_(True))
        if requested_ids is not None:
            if not requested_ids:
                return []
            stmt = stmt.where(Developer.id.in_(requested_ids))
        stmt = stmt.order_by(Developer.display_name.asc())
        result = await self._session.execute(stmt)
        return [row[0] for row in result.all()]

    async def resolve_active_project_ids(
        self, requested_ids: list[uuid.UUID] | None
    ) -> list[uuid.UUID]:
        """Return ordered active project UUIDs filtered by requested_ids if given."""
        stmt = select(Project.id).where(Project.is_active.is_(True))
        if requested_ids is not None:
            if not requested_ids:
                return []
            stmt = stmt.where(Project.id.in_(requested_ids))
        stmt = stmt.order_by(Project.name.asc())
        result = await self._session.execute(stmt)
        return [row[0] for row in result.all()]

    async def aggregate_totals(
        self, predicates: list[ColumnElement[Any]]
    ) -> tuple[int, int, int, int, int]:
        """Return (added, removed, commits, active_projects, active_developers)."""
        stmt = select(
            func.coalesce(func.sum(Commit.additions), 0),
            func.coalesce(func.sum(Commit.deletions), 0),
            func.count(Commit.id),
            func.count(func.distinct(Commit.project_id)),
            func.count(func.distinct(Commit.developer_id)),
        ).where(*predicates)
        row = (await self._session.execute(stmt)).one()
        return int(row[0]), int(row[1]), int(row[2]), int(row[3]), int(row[4])

    async def aggregate_by_developer(
        self, predicates: list[ColumnElement[Any]]
    ) -> dict[uuid.UUID, tuple[int, int, int, int]]:
        """Return per-developer (added, removed, commits, active_projects)."""
        stmt = (
            select(
                Commit.developer_id,
                func.coalesce(func.sum(Commit.additions), 0),
                func.coalesce(func.sum(Commit.deletions), 0),
                func.count(Commit.id),
                func.count(func.distinct(Commit.project_id)),
            )
            .where(*predicates, Commit.developer_id.is_not(None))
            .group_by(Commit.developer_id)
        )
        result = await self._session.execute(stmt)
        return {
            row[0]: (int(row[1]), int(row[2]), int(row[3]), int(row[4]))
            for row in result.all()
            if row[0] is not None
        }

    async def aggregate_by_project(
        self, predicates: list[ColumnElement[Any]]
    ) -> dict[uuid.UUID, tuple[int, int, int, int, datetime | None]]:
        """Return per-project (added, removed, commits, active_developers, last_activity_at)."""
        stmt = (
            select(
                Commit.project_id,
                func.coalesce(func.sum(Commit.additions), 0),
                func.coalesce(func.sum(Commit.deletions), 0),
                func.count(Commit.id),
                func.count(func.distinct(Commit.developer_id)),
                func.max(Commit.committed_at),
            )
            .where(*predicates)
            .group_by(Commit.project_id)
        )
        result = await self._session.execute(stmt)
        return {
            row[0]: (int(row[1]), int(row[2]), int(row[3]), int(row[4]), row[5])
            for row in result.all()
        }

    async def aggregate_breakdown(
        self, predicates: list[ColumnElement[Any]]
    ) -> list[tuple[uuid.UUID, uuid.UUID, int, int, int]]:
        """Return grouped (project_id, developer_id, added, removed, commits)."""
        stmt = (
            select(
                Commit.project_id,
                Commit.developer_id,
                func.coalesce(func.sum(Commit.additions), 0),
                func.coalesce(func.sum(Commit.deletions), 0),
                func.count(Commit.id),
            )
            .where(*predicates, Commit.developer_id.is_not(None))
            .group_by(Commit.project_id, Commit.developer_id)
        )
        result = await self._session.execute(stmt)
        return [
            (row[0], row[1], int(row[2]), int(row[3]), int(row[4]))
            for row in result.all()
            if row[1] is not None
        ]

    async def aggregate_daily(
        self,
        predicates: list[ColumnElement[Any]],
        *,
        stack_by: Literal["developer", "project"],
    ) -> dict[tuple[date, uuid.UUID], tuple[int, int, int]]:
        """Return grouped (report_date, entity_id) -> (added, removed, commits)."""
        stack_column = Commit.developer_id if stack_by == "developer" else Commit.project_id
        extra = [Commit.developer_id.is_not(None)] if stack_by == "developer" else []
        stmt = (
            select(
                Commit.report_date,
                stack_column,
                func.coalesce(func.sum(Commit.additions), 0),
                func.coalesce(func.sum(Commit.deletions), 0),
                func.count(Commit.id),
            )
            .where(*predicates, *extra)
            .group_by(Commit.report_date, stack_column)
        )
        result = await self._session.execute(stmt)
        return {
            (row[0], row[1]): (int(row[2]), int(row[3]), int(row[4]))
            for row in result.all()
            if row[1] is not None
        }

    async def list_commit_time_facts(
        self,
        predicates: list[ColumnElement[Any]],
        *,
        stack_by: Literal["developer", "project"],
    ) -> list[tuple[datetime, uuid.UUID, int, int]]:
        """Return (committed_at, entity_id, additions, deletions) for local TZ bucketing."""
        stack_column = Commit.developer_id if stack_by == "developer" else Commit.project_id
        extra = [Commit.developer_id.is_not(None)] if stack_by == "developer" else []
        stmt = select(
            Commit.committed_at,
            stack_column,
            Commit.additions,
            Commit.deletions,
        ).where(*predicates, *extra)
        result = await self._session.execute(stmt)
        return [
            (row[0], row[1], int(row[2]), int(row[3])) for row in result.all() if row[1] is not None
        ]

    async def get_latest_sync_timestamp(self, project_ids: list[uuid.UUID]) -> datetime | None:
        """Return the most recent successful sync timestamp across scoped projects."""
        if not project_ids:
            return None
        stmt = select(func.max(ProjectSyncState.last_success_at)).where(
            ProjectSyncState.project_id.in_(project_ids)
        )
        return (await self._session.execute(stmt)).scalar_one_or_none()

    async def get_developers_map(
        self, developer_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, Developer]:
        """Return a mapping of developer UUID to ORM row for summary CSV rendering."""
        if not developer_ids:
            return {}
        stmt = select(Developer).where(Developer.id.in_(developer_ids))
        rows = (await self._session.execute(stmt)).scalars().all()
        return {row.id: row for row in rows}

    async def get_projects_map(self, project_ids: list[uuid.UUID]) -> dict[uuid.UUID, Project]:
        """Return a mapping of project UUID to ORM row for summary CSV rendering."""
        if not project_ids:
            return {}
        stmt = select(Project).where(Project.id.in_(project_ids))
        rows = (await self._session.execute(stmt)).scalars().all()
        return {row.id: row for row in rows}

    async def list_commit_line_facts(
        self, predicates: list[ColumnElement[Any]]
    ) -> list[tuple[int, int]]:
        """Return (additions, deletions) for all qualifying commits for size & churn metrics."""
        stmt = select(Commit.additions, Commit.deletions).where(*predicates)
        result = await self._session.execute(stmt)
        return [(int(row[0]), int(row[1])) for row in result.all()]

    async def count_outlier_commits(
        self,
        base_predicates: list[ColumnElement[Any]],
        *,
        max_commit_lines: int,
    ) -> int:
        """Count qualifying commits excluded because total lines exceeded ``max_commit_lines``."""
        stmt = select(func.count(Commit.id)).where(
            *base_predicates,
            (Commit.additions + Commit.deletions) > max_commit_lines,
        )
        return int((await self._session.execute(stmt)).scalar_one())

    async def count_indexed_and_total_commits(
        self, predicates: list[ColumnElement[Any]]
    ) -> tuple[int, int]:
        """Return ``(indexed_commits, total_commits)`` within the active filter scope."""
        stmt = select(
            func.coalesce(func.sum(case((Commit.files_indexed.is_(True), 1), else_=0)), 0),
            func.count(Commit.id),
        ).where(*predicates)
        row = (await self._session.execute(stmt)).one()
        return int(row[0]), int(row[1])

    async def list_non_excluded_commit_files(
        self, predicates: list[ColumnElement[Any]]
    ) -> list[tuple[uuid.UUID, uuid.UUID, str, str, uuid.UUID | None, str, int, int]]:
        """Return non-excluded commit file facts for language and hotspot analytics.

        Returns tuples of:
            ``(commit_id, project_id, project_name, repository_path,
               developer_id, file_path, additions, deletions)``.
        """
        stmt = (
            select(
                Commit.id,
                Commit.project_id,
                Project.name,
                Project.repository_path,
                Commit.developer_id,
                CommitFile.file_path,
                CommitFile.additions,
                CommitFile.deletions,
            )
            .join(CommitFile, CommitFile.commit_id == Commit.id)
            .join(Project, Project.id == Commit.project_id)
            .where(
                *predicates,
                Commit.files_indexed.is_(True),
                CommitFile.is_excluded.is_(False),
            )
        )
        result = await self._session.execute(stmt)
        return [
            (
                row[0],
                row[1],
                str(row[2]),
                str(row[3]),
                row[4],
                str(row[5]),
                int(row[6]),
                int(row[7]),
            )
            for row in result.all()
        ]
