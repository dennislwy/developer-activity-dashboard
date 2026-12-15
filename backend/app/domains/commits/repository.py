"""Database repository for filtered commit listings, search, detail, and CSV export."""

import uuid
from typing import Any, Literal

from sqlalchemy import ColumnElement, UnaryExpression, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domains.commits.models import Commit, CommitBranch
from app.domains.developers.models import Developer
from app.domains.projects.models import Project

CommitSortBy = Literal[
    "commit",
    "project",
    "developer",
    "added",
    "removed",
    "total",
    "committed_at",
]
SortDir = Literal["asc", "desc"]


def _build_order_by(sort_by: CommitSortBy, sort_dir: SortDir) -> list[UnaryExpression[Any]]:
    """Build deterministic SQLAlchemy ORDER BY clauses for commit listing queries."""
    is_asc = sort_dir == "asc"
    if sort_by == "commit":
        title_expr = func.lower(Commit.title)
        ordered_primary: UnaryExpression[Any] = title_expr.asc() if is_asc else title_expr.desc()
    elif sort_by == "project":
        project_expr = func.lower(Project.name)
        ordered_primary = project_expr.asc() if is_asc else project_expr.desc()
    elif sort_by == "developer":
        dev_expr = func.lower(func.coalesce(Developer.display_name, Commit.author_name, ""))
        ordered_primary = dev_expr.asc() if is_asc else dev_expr.desc()
    elif sort_by == "added":
        ordered_primary = Commit.additions.asc() if is_asc else Commit.additions.desc()
    elif sort_by == "removed":
        ordered_primary = Commit.deletions.asc() if is_asc else Commit.deletions.desc()
    elif sort_by == "total":
        total_expr = Commit.additions + Commit.deletions
        ordered_primary = total_expr.asc() if is_asc else total_expr.desc()
    else:
        ordered_primary = Commit.committed_at.asc() if is_asc else Commit.committed_at.desc()

    if sort_by == "committed_at":
        return [ordered_primary, Commit.sha.asc()]
    return [ordered_primary, Commit.committed_at.desc(), Commit.sha.asc()]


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
        sort_by: CommitSortBy = "committed_at",
        sort_dir: SortDir = "desc",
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
            .order_by(*_build_order_by(sort_by, sort_dir))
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
        sort_by: CommitSortBy = "committed_at",
        sort_dir: SortDir = "desc",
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
            .order_by(*_build_order_by(sort_by, sort_dir))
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
            .options(selectinload(Commit.branches), selectinload(Commit.files))
            .where(Commit.project_id == project_id, func.lower(Commit.sha) == cleaned_sha)
        )
        row = (await self._session.execute(stmt)).one_or_none()
        if row is None:
            return None
        return row[0], row[1], row[2]
