"""Commit listing, commit detail, and CSV export endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import Response

from app.api.deps import AppSettings, CurrentUser, DbSession, ReportScopeDep
from app.domains.commits.repository import CommitSortBy, SortDir
from app.domains.commits.schemas import CommitDetailResponse, CommitListResponse
from app.domains.commits.service import CommitService

router = APIRouter(tags=["commits"])


@router.get("/commits", response_model=CommitListResponse)
async def list_commits(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    q: Annotated[str | None, Query(max_length=200)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 12,
    sort_by: Annotated[CommitSortBy, Query()] = "committed_at",
    sort_dir: Annotated[SortDir, Query()] = "desc",
) -> CommitListResponse:
    """Return a filtered, searchable, sortable, paginated list of qualifying commits."""
    service = CommitService(session, settings)
    return await service.list_commits(
        scope,
        query=q,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )


@router.get("/commits/export.csv")
async def export_commits_csv(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    q: Annotated[str | None, Query(max_length=200)] = None,
    sort_by: Annotated[CommitSortBy, Query()] = "committed_at",
    sort_dir: Annotated[SortDir, Query()] = "desc",
) -> Response:
    """Export all commits matching the active filters and search query as CSV."""
    service = CommitService(session, settings)
    csv_body = await service.export_commits_csv(
        scope,
        query=q,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    filename = f"developer-activity-{scope.from_date.isoformat()}-{scope.to_date.isoformat()}.csv"
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/projects/{project_id}/commits/{sha}", response_model=CommitDetailResponse)
async def get_commit_detail(
    project_id: uuid.UUID,
    sha: str,
    session: DbSession,
    settings: AppSettings,
    _user: CurrentUser,
) -> CommitDetailResponse:
    """Return full metadata and line statistics for one commit in a project."""
    service = CommitService(session, settings)
    return await service.get_commit_detail(project_id=project_id, sha=sha)
