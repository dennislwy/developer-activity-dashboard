"""Pydantic response schemas for analytics summary, breakdown, and daily endpoints."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class AnalyticsTotals(BaseModel):
    """Overall KPI totals for the active filtered dataset."""

    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0
    active_projects: int = 0
    active_developers: int = 0


class DeveloperSummaryItem(BaseModel):
    """Per-developer rollup returned in /analytics/summary."""

    developer_id: uuid.UUID
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0
    active_projects: int = 0
    contribution_percent: float = 0.0


class ProjectSummaryItem(BaseModel):
    """Per-project rollup returned in /analytics/summary."""

    project_id: uuid.UUID
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0
    active_developers: int = 0
    last_activity_at: datetime | None = None


class AnalyticsSummaryResponse(BaseModel):
    """Response model for GET /api/v1/analytics/summary."""

    model_config = ConfigDict(populate_by_name=True)

    from_date: date = Field(alias="from")
    to_date: date = Field(alias="to")
    timezone: str
    totals: AnalyticsTotals
    developers: list[DeveloperSummaryItem]
    projects: list[ProjectSummaryItem]
    data_as_of: datetime | None = None


class BreakdownItem(BaseModel):
    """Single (project_id, developer_id) cell in the canonical breakdown matrix."""

    project_id: uuid.UUID
    developer_id: uuid.UUID
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0


class AnalyticsBreakdownResponse(BaseModel):
    """Response model for GET /api/v1/analytics/breakdown."""

    items: list[BreakdownItem]


class DailySeriesItem(BaseModel):
    """Single developer or project stack entry for a calendar day."""

    id: uuid.UUID
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0


class DailyBucketItem(BaseModel):
    """Single local calendar date bucket with stacked series values."""

    date: date
    weekday: str
    total_lines: int = 0
    series: list[DailySeriesItem]


class AnalyticsDailyResponse(BaseModel):
    """Response model for GET /api/v1/analytics/daily."""

    stack_by: Literal["developer", "project"]
    timezone: str
    days: list[DailyBucketItem]


class WeekdayBucketItem(BaseModel):
    """Single Monday-start weekday bucket (0=Mon .. 6=Sun) with stacked series values."""

    weekday_index: int
    weekday: str
    total_lines: int = 0
    commits: int = 0
    series: list[DailySeriesItem]


class HourBucketItem(BaseModel):
    """Single local hour-of-day bucket (0..23) with stacked series values."""

    hour: int
    label: str
    total_lines: int = 0
    commits: int = 0
    series: list[DailySeriesItem]


class AnalyticsTimeDistributionResponse(BaseModel):
    """Response model for GET /api/v1/analytics/time-distribution."""

    stack_by: Literal["developer", "project"]
    timezone: str
    weekdays: list[WeekdayBucketItem]
    hours: list[HourBucketItem]
