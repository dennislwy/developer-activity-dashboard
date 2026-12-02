"""Analytics summary, breakdown matrix, and daily activity endpoints."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.api.deps import AppSettings, CurrentUser, DbSession, ReportScopeDep
from app.domains.analytics.schemas import (
    AnalyticsBreakdownResponse,
    AnalyticsDailyResponse,
    AnalyticsSummaryResponse,
)
from app.domains.analytics.service import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=AnalyticsSummaryResponse)
async def get_analytics_summary(
    session: DbSession,
    settings: AppSettings,
    scope: ReportScopeDep,
    _user: CurrentUser,
) -> AnalyticsSummaryResponse:
    """Return KPI totals plus per-developer and per-project rollups."""
    service = AnalyticsService(session, settings)
    return await service.get_summary(scope)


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
