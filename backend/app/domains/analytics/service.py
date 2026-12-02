"""Analytics business logic computing summaries, matrices, and zero-filled daily trends."""

from datetime import timedelta
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.domains.analytics.filters import ReportFilterScope, build_commit_predicates
from app.domains.analytics.repository import AnalyticsRepository
from app.domains.analytics.schemas import (
    AnalyticsBreakdownResponse,
    AnalyticsDailyResponse,
    AnalyticsSummaryResponse,
    AnalyticsTotals,
    BreakdownItem,
    DailyBucketItem,
    DailySeriesItem,
    DeveloperSummaryItem,
    ProjectSummaryItem,
)

_WEEKDAY_LABELS: tuple[str, ...] = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


class AnalyticsService:
    """Computes reconciled KPIs, breakdowns, and daily activity series."""

    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._repo = AnalyticsRepository(session)
        self._settings = settings

    async def get_summary(self, scope: ReportFilterScope) -> AnalyticsSummaryResponse:
        """Compute overall KPIs plus per-developer and per-project totals."""
        if scope.is_explicitly_empty:
            return AnalyticsSummaryResponse(
                from_date=scope.from_date,
                to_date=scope.to_date,
                timezone=scope.timezone_name,
                totals=AnalyticsTotals(),
                developers=[],
                projects=[],
                data_as_of=None,
            )

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        data_as_of = await self._repo.get_latest_sync_timestamp(proj_ids)

        if not dev_ids or not proj_ids:
            return AnalyticsSummaryResponse(
                from_date=scope.from_date,
                to_date=scope.to_date,
                timezone=scope.timezone_name,
                totals=AnalyticsTotals(),
                developers=[DeveloperSummaryItem(developer_id=d) for d in dev_ids],
                projects=[ProjectSummaryItem(project_id=p) for p in proj_ids],
                data_as_of=data_as_of,
            )

        predicates = build_commit_predicates(
            scope,
            self._settings,
            effective_developer_ids=dev_ids,
            effective_project_ids=proj_ids,
        )
        (
            added,
            removed,
            commits,
            active_projects,
            active_developers,
        ) = await self._repo.aggregate_totals(predicates)
        total_lines = added + removed

        dev_stats = await self._repo.aggregate_by_developer(predicates)
        proj_stats = await self._repo.aggregate_by_project(predicates)

        dev_items: list[DeveloperSummaryItem] = []
        for dev_id in dev_ids:
            d_added, d_removed, d_commits, d_projects = dev_stats.get(dev_id, (0, 0, 0, 0))
            d_total = d_added + d_removed
            pct = round(100.0 * d_total / total_lines, 4) if total_lines > 0 else 0.0
            dev_items.append(
                DeveloperSummaryItem(
                    developer_id=dev_id,
                    added=d_added,
                    removed=d_removed,
                    total_lines=d_total,
                    commits=d_commits,
                    active_projects=d_projects,
                    contribution_percent=pct,
                )
            )
        dev_items.sort(key=lambda item: (-item.total_lines, str(item.developer_id)))

        proj_items: list[ProjectSummaryItem] = []
        for proj_id in proj_ids:
            p_added, p_removed, p_commits, p_devs, last_act = proj_stats.get(
                proj_id, (0, 0, 0, 0, None)
            )
            proj_items.append(
                ProjectSummaryItem(
                    project_id=proj_id,
                    added=p_added,
                    removed=p_removed,
                    total_lines=p_added + p_removed,
                    commits=p_commits,
                    active_developers=p_devs,
                    last_activity_at=last_act,
                )
            )
        proj_items.sort(key=lambda item: (-item.total_lines, str(item.project_id)))

        return AnalyticsSummaryResponse(
            from_date=scope.from_date,
            to_date=scope.to_date,
            timezone=scope.timezone_name,
            totals=AnalyticsTotals(
                added=added,
                removed=removed,
                total_lines=total_lines,
                commits=commits,
                active_projects=active_projects,
                active_developers=active_developers,
            ),
            developers=dev_items,
            projects=proj_items,
            data_as_of=data_as_of,
        )

    async def get_breakdown(self, scope: ReportFilterScope) -> AnalyticsBreakdownResponse:
        """Compute canonical project x developer matrix for stacked bar charts."""
        if scope.is_explicitly_empty:
            return AnalyticsBreakdownResponse(items=[])

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        if not dev_ids or not proj_ids:
            return AnalyticsBreakdownResponse(items=[])

        predicates = build_commit_predicates(
            scope,
            self._settings,
            effective_developer_ids=dev_ids,
            effective_project_ids=proj_ids,
        )
        rows = await self._repo.aggregate_breakdown(predicates)
        items = [
            BreakdownItem(
                project_id=project_id,
                developer_id=developer_id,
                added=added,
                removed=removed,
                total_lines=added + removed,
                commits=commits,
            )
            for project_id, developer_id, added, removed, commits in rows
        ]
        items.sort(key=lambda item: (str(item.project_id), str(item.developer_id)))
        return AnalyticsBreakdownResponse(items=items)

    async def get_daily(
        self,
        scope: ReportFilterScope,
        *,
        stack_by: Literal["developer", "project"] = "developer",
    ) -> AnalyticsDailyResponse:
        """Compute daily stacked line counts with every calendar date zero-filled."""
        all_dates = [
            scope.from_date + timedelta(days=offset)
            for offset in range((scope.to_date - scope.from_date).days + 1)
        ]

        if scope.is_explicitly_empty:
            return AnalyticsDailyResponse(
                stack_by=stack_by,
                timezone=scope.timezone_name,
                days=[
                    DailyBucketItem(
                        date=day,
                        weekday=_WEEKDAY_LABELS[day.weekday()],
                        total_lines=0,
                        series=[],
                    )
                    for day in all_dates
                ],
            )

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        series_ids = dev_ids if stack_by == "developer" else proj_ids

        buckets: dict[tuple, tuple[int, int, int]] = {}
        if dev_ids and proj_ids:
            predicates = build_commit_predicates(
                scope,
                self._settings,
                effective_developer_ids=dev_ids,
                effective_project_ids=proj_ids,
            )
            buckets = await self._repo.aggregate_daily(predicates, stack_by=stack_by)

        days: list[DailyBucketItem] = []
        for day in all_dates:
            series: list[DailySeriesItem] = []
            day_total = 0
            for entity_id in series_ids:
                added, removed, commits = buckets.get((day, entity_id), (0, 0, 0))
                total = added + removed
                day_total += total
                series.append(
                    DailySeriesItem(
                        id=entity_id,
                        added=added,
                        removed=removed,
                        total_lines=total,
                        commits=commits,
                    )
                )
            days.append(
                DailyBucketItem(
                    date=day,
                    weekday=_WEEKDAY_LABELS[day.weekday()],
                    total_lines=day_total,
                    series=series,
                )
            )

        return AnalyticsDailyResponse(
            stack_by=stack_by,
            timezone=scope.timezone_name,
            days=days,
        )
