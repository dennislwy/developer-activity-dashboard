"""Analytics summary, breakdown matrix, file insights, commit insights, and daily endpoints."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query
from fastapi.responses import Response

from app.api.deps import AppSettings, CurrentUser, DbSession, ReportScopeDep
from app.domains.analytics.schemas import (
    AnalyticsBreakdownResponse,
    AnalyticsCommitInsightsResponse,
    AnalyticsDailyResponse,
    AnalyticsFileInsightsResponse,
    AnalyticsSummaryResponse,
    AnalyticsTimeDistributionResponse,
)
from app.domains.analytics.service import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=AnalyticsSummaryResponse)
async def get_analytics_summary(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    compare: Annotated[bool, Query()] = True,
) -> AnalyticsSummaryResponse:
    """Return KPI totals, per-developer/per-project rollups, and optional prior-period deltas."""
    service = AnalyticsService(session, settings)
    return await service.get_summary(scope, compare=compare)


@router.get("/summary/export.csv")
async def export_analytics_summary_csv(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    group_by: Annotated[Literal["developer", "project"], Query()] = "developer",
    compare: Annotated[bool, Query()] = True,
) -> Response:
    """Export per-developer or per-project summary rollups as a formula-safe UTF-8 CSV."""
    service = AnalyticsService(session, settings)
    csv_body = await service.export_summary_csv(scope, group_by=group_by, compare=compare)
    filename = (
        f"developer-activity-summary-{group_by}s-"
        f"{scope.from_date.isoformat()}-{scope.to_date.isoformat()}.csv"
    )
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/files", response_model=AnalyticsFileInsightsResponse)
async def get_analytics_files(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    hotspot_limit: Annotated[int, Query(ge=1, le=50)] = 15,
) -> AnalyticsFileInsightsResponse:
    """Return non-excluded language/file-type breakdown and top changed files & directories."""
    service = AnalyticsService(session, settings)
    return await service.get_file_insights(scope, hotspot_limit=hotspot_limit)


@router.get("/commit-insights", response_model=AnalyticsCommitInsightsResponse)
async def get_analytics_commit_insights(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
) -> AnalyticsCommitInsightsResponse:
    """Return commit size distribution buckets and additions-vs-deletions churn statistics."""
    service = AnalyticsService(session, settings)
    return await service.get_commit_insights(scope)


@router.get("/breakdown", response_model=AnalyticsBreakdownResponse)
async def get_analytics_breakdown(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
) -> AnalyticsBreakdownResponse:
    """Return the grouped project x developer matrix for stacked bar charts."""
    service = AnalyticsService(session, settings)
    return await service.get_breakdown(scope)


@router.get("/daily", response_model=AnalyticsDailyResponse)
async def get_analytics_daily(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    stack_by: Annotated[Literal["developer", "project"], Query()] = "developer",
) -> AnalyticsDailyResponse:
    """Return daily stacked line totals with zero-filled calendar dates."""
    service = AnalyticsService(session, settings)
    return await service.get_daily(scope, stack_by=stack_by)


@router.get("/time-distribution", response_model=AnalyticsTimeDistributionResponse)
async def get_analytics_time_distribution(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
    stack_by: Annotated[Literal["developer", "project"], Query()] = "developer",
) -> AnalyticsTimeDistributionResponse:
    """Return weekday (Mon-Sun) and hour-of-day (00-23) stacked line totals in reporting TZ."""
    service = AnalyticsService(session, settings)
    return await service.get_time_distribution(scope, stack_by=stack_by)
