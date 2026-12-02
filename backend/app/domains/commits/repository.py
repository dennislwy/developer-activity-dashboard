"""Database repository for filtered commit listings, search, detail, and CSV export."""

import uuid
from typing import Any

from sqlalchemy import ColumnElement, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domains.commits.models import Commit, CommitBranch
from app.domains.developers.models import Developer
from app.domains.projects.models import Project


def _build_search_predicate(query: str | None) -> ColumnElement[Any] | None:
    """Build a case-insensitive keyword filter matching commit, project, developer, or branch."""
    if not query or not query.strip():
        return None
    pattern = f"%{query.strip().lower()}%"
    branch_exists = exists(
        select(CommitBranch.commit_id).where(
            CommitBranch.commit_id == Commit.id,
            func.lower(CommitBranch.branch_name).like(pattern),
        )
    )
    return or_(
        func.lower(Commit.title).like(pattern),
        func.lower(Commit.message).like(pattern),
        func.lower(Commit.sha).like(pattern),
        func.lower(Project.name).like(pattern),
        func.lower(Project.repository_path).like(pattern),
        func.lower(func.coalesce(Developer.display_name, "")).like(pattern),
        func.lower(Commit.author_name).like(pattern),
        branch_exists,
    )


class CommitRepository:
    """Async repository for commit queries using shared analytics predicates."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def search_paginated(
        self,
        predicates: list[ColumnElement[Any]],
        *,
        query: str | None,
        page: int,
        page_size: int,
    ) -> tuple[list[Commit], int]:
        """Return a stable page of matching commits and the total matching count."""
        all_predicates = list(predicates)
        search_pred = _build_search_predicate(query)
        if search_pred is not None:
            all_predicates.append(search_pred)

        base_join = (
            select(Commit)
            .join(Project, Commit.project_id == Project.id)
            .outerjoin(Developer, Commit.developer_id == Developer.id)
            .where(*all_predicates)
        )

        count_stmt = (
            select(func.count(Commit.id))
            .select_from(Commit)
            .join(Project, Commit.project_id == Project.id)
            .outerjoin(Developer, Commit.developer_id == Developer.id)
            .where(*all_predicates)
        )
        total = int((await self._session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        page_stmt = (
            base_join.options(selectinload(Commit.branches))
            .order_by(Commit.committed_at.desc(), Commit.sha.asc())
            .offset(offset)
            .limit(page_size)
        )
        items = list((await self._session.execute(page_stmt)).scalars().all())
        return items, total

    async def list_for_export(
        self,
        predicates: list[ColumnElement[Any]],
        *,
        query: str | None,
    ) -> list[tuple[Commit, Project, Developer | None]]:
        """Return all matching commits with joined project and developer for CSV export."""
        all_predicates = list(predicates)
        search_pred = _build_search_predicate(query)
        if search_pred is not None:
            all_predicates.append(search_pred)

        stmt = (
            select(Commit, Project, Developer)
            .join(Project, Commit.project_id == Project.id)
            .outerjoin(Developer, Commit.developer_id == Developer.id)
            .options(selectinload(Commit.branches))
            .where(*all_predicates)
            .order_by(Commit.committed_at.desc(), Commit.sha.asc())
        )
        result = await self._session.execute(stmt)
        return [(row[0], row[1], row[2]) for row in result.all()]

    async def get_detail(
        self,
        *,
        project_id: uuid.UUID,
        sha: str,
    ) -> tuple[Commit, Project, Developer | None] | None:
        """Fetch a single commit by (project_id, full or prefix sha)."""
        cleaned_sha = sha.strip().lower()
        stmt = (
            select(Commit, Project, Developer)
            .join(Project, Commit.project_id == Project.id)
            .outerjoin(Developer, Commit.developer_id == Developer.id)
            .options(selectinload(Commit.branches))
            .where(Commit.project_id == project_id, func.lower(Commit.sha) == cleaned_sha)
        )
        row = (await self._session.execute(stmt)).one_or_none()
        if row is None:
            return None
        return row[0], row[1], row[2]
