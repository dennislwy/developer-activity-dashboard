"""Business logic for commit listing, commit details, and CSV export."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.domains.analytics.filters import ReportFilterScope, build_commit_predicates
from app.domains.analytics.repository import AnalyticsRepository
from app.domains.commits.csv_export import render_commits_csv
from app.domains.commits.models import Commit
from app.domains.commits.repository import CommitRepository, CommitSortBy, SortDir
from app.domains.commits.schemas import (
    CommitDetailResponse,
    CommitFileItem,
    CommitListItem,
    CommitListResponse,
)


def _to_commit_list_item(commit: Commit) -> CommitListItem:
    """Serialize a Commit ORM instance into a CommitListItem."""
    raw_total = commit.raw_additions + commit.raw_deletions
    effective_total = commit.additions + commit.deletions
    excluded_lines = max(0, raw_total - effective_total) if commit.files_indexed else 0
    return CommitListItem(
        project_id=commit.project_id,
        developer_id=commit.developer_id,
        sha=commit.sha,
        short_sha=commit.sha[:7],
        title=commit.title,
        committed_at=commit.committed_at,
        added=commit.additions,
        removed=commit.deletions,
        total_lines=effective_total,
        excluded_lines=excluded_lines,
        branches=sorted(branch.branch_name for branch in commit.branches),
        web_url=commit.web_url,
    )


class CommitService:
    """Serves commit listings, commit details, and full filtered CSV exports."""

    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._repo = CommitRepository(session)
        self._analytics_repo = AnalyticsRepository(session)
        self._settings = settings

    async def list_commits(
        self,
        scope: ReportFilterScope,
        *,
        query: str | None = None,
        page: int = 1,
        page_size: int = 12,
        sort_by: CommitSortBy = "committed_at",
        sort_dir: SortDir = "desc",
    ) -> CommitListResponse:
        """Return a paginated, searchable, sortable list of qualifying commits."""
        if scope.is_explicitly_empty:
            return CommitListResponse(items=[], page=page, page_size=page_size, total=0)

        dev_ids = await self._analytics_repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._analytics_repo.resolve_active_project_ids(scope.project_ids)
        if not dev_ids or not proj_ids:
            return CommitListResponse(items=[], page=page, page_size=page_size, total=0)

        predicates = build_commit_predicates(
            scope,
            self._settings,
            effective_developer_ids=dev_ids,
            effective_project_ids=proj_ids,
        )
        commits, total = await self._repo.search_paginated(
            predicates,
            query=query,
            page=page,
            page_size=page_size,
            sort_by=sort_by,
            sort_dir=sort_dir,
        )
        return CommitListResponse(
            items=[_to_commit_list_item(commit) for commit in commits],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get_commit_detail(
        self,
        *,
        project_id: uuid.UUID,
        sha: str,
    ) -> CommitDetailResponse:
        """Return full metadata and line statistics for a single commit."""
        row = await self._repo.get_detail(project_id=project_id, sha=sha)
        if row is None:
            raise NotFoundError(f"Commit {sha} not found in project {project_id}")

        commit, project, developer = row
        raw_added = commit.raw_additions if commit.files_indexed else commit.additions
        raw_removed = commit.raw_deletions if commit.files_indexed else commit.deletions
        sorted_files = sorted(
            commit.files,
            key=lambda f: (f.is_excluded, -(f.additions + f.deletions), f.file_path.lower()),
        )
        return CommitDetailResponse(
            project_id=commit.project_id,
            project_name=project.name,
            repository_path=project.repository_path,
            developer_id=commit.developer_id,
            developer_name=developer.display_name if developer is not None else None,
            sha=commit.sha,
            short_sha=commit.sha[:7],
            title=commit.title,
            message=commit.message,
            author_name=commit.author_name,
            author_email=commit.author_email,
            authored_at=commit.authored_at,
            committed_at=commit.committed_at,
            parent_count=commit.parent_count,
            added=commit.additions,
            removed=commit.deletions,
            total_lines=commit.additions + commit.deletions,
            raw_added=raw_added,
            raw_removed=raw_removed,
            raw_total_lines=raw_added + raw_removed,
            excluded_added=max(0, raw_added - commit.additions),
            excluded_removed=max(0, raw_removed - commit.deletions),
            files_indexed=commit.files_indexed,
            files=[
                CommitFileItem(
                    file_path=file_row.file_path,
                    old_path=file_row.old_path,
                    added=file_row.additions,
                    removed=file_row.deletions,
                    total_lines=file_row.additions + file_row.deletions,
                    is_generated=file_row.is_generated,
                    is_excluded=file_row.is_excluded,
                    too_large=file_row.too_large,
                )
                for file_row in sorted_files
            ],
            branches=sorted(branch.branch_name for branch in commit.branches),
            web_url=commit.web_url,
        )

    async def export_commits_csv(
        self,
        scope: ReportFilterScope,
        *,
        query: str | None = None,
        sort_by: CommitSortBy = "committed_at",
        sort_dir: SortDir = "desc",
    ) -> str:
        """Generate a CSV export containing all commits matching filters and search."""
        if scope.is_explicitly_empty:
            return render_commits_csv([], tz=scope.timezone)

        dev_ids = await self._analytics_repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._analytics_repo.resolve_active_project_ids(scope.project_ids)
        if not dev_ids or not proj_ids:
            return render_commits_csv([], tz=scope.timezone)

        predicates = build_commit_predicates(
            scope,
            self._settings,
            effective_developer_ids=dev_ids,
            effective_project_ids=proj_ids,
        )
        rows = await self._repo.list_for_export(
            predicates,
            query=query,
            sort_by=sort_by,
            sort_dir=sort_dir,
        )
        return render_commits_csv(rows, tz=scope.timezone)
