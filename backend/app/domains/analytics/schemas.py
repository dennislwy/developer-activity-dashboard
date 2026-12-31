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


class MetricDelta(BaseModel):
    """Period-over-period delta for a single integer KPI metric."""

    current: int = 0
    previous: int = 0
    diff: int = 0
    percent: float | None = None


class AnalyticsTotalsDelta(BaseModel):
    """Period-over-period deltas for all top-level KPI metrics."""

    added: MetricDelta
    removed: MetricDelta
    total_lines: MetricDelta
    commits: MetricDelta
    active_projects: MetricDelta
    active_developers: MetricDelta


class EntityPeriodDelta(BaseModel):
    """Period-over-period comparison metrics for a single developer or project."""

    id: uuid.UUID
    previous_total_lines: int = 0
    previous_commits: int = 0
    total_lines_diff: int = 0
    total_lines_delta_percent: float | None = None
    commits_diff: int = 0
    commits_delta_percent: float | None = None


class AnalyticsSummaryComparison(BaseModel):
    """Immediately preceding equal-length period summary and deltas."""

    previous_from: date
    previous_to: date
    period_days: int
    previous_totals: AnalyticsTotals
    deltas: AnalyticsTotalsDelta
    developers: list[EntityPeriodDelta]
    projects: list[EntityPeriodDelta]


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
    comparison: AnalyticsSummaryComparison | None = None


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


class LanguageSummaryItem(BaseModel):
    """Aggregated non-excluded line and commit volume for a single language or file type."""

    language: str
    extensions: list[str]
    color: str
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0
    files_count: int = 0
    share_percent: float = 0.0


class HotspotContributorItem(BaseModel):
    """Per-developer contribution breakdown for a hotspot file or directory."""

    developer_id: uuid.UUID
    total_lines: int = 0
    commits: int = 0


class FileHotspotItem(BaseModel):
    """Most frequently or heavily changed non-excluded file within the active scope."""

    project_id: uuid.UUID
    project_name: str
    repository_path: str
    file_path: str
    directory: str
    language: str
    language_color: str
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0
    active_developers: int = 0
    contributors: list[HotspotContributorItem] = Field(default_factory=list)


class DirectoryHotspotItem(BaseModel):
    """Aggregated churn and volume for a repository directory bucket."""

    project_id: uuid.UUID
    project_name: str
    directory: str
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    commits: int = 0
    files_count: int = 0
    active_developers: int = 0
    contributors: list[HotspotContributorItem] = Field(default_factory=list)


class AnalyticsFileInsightsResponse(BaseModel):
    """Response model for GET /api/v1/analytics/files."""

    indexed_commits: int = 0
    total_commits: int = 0
    total_file_lines: int = 0
    languages: list[LanguageSummaryItem]
    hotspots: list[FileHotspotItem]
    directories: list[DirectoryHotspotItem]


class CommitSizeBucketItem(BaseModel):
    """Commit count and line volume for a commit size classification bucket."""

    key: Literal["xs", "s", "m", "l", "xl"]
    label: str
    range_label: str
    commits: int = 0
    total_lines: int = 0
    added: int = 0
    removed: int = 0
    percent_commits: float = 0.0


class CommitChurnSummary(BaseModel):
    """Aggregate commit-size percentiles and additions-vs-deletions churn statistics."""

    total_commits: int = 0
    added: int = 0
    removed: int = 0
    total_lines: int = 0
    net_lines: int = 0
    addition_ratio_percent: float = 0.0
    deletion_ratio_percent: float = 0.0
    avg_lines_per_commit: float = 0.0
    median_lines_per_commit: float = 0.0
    p90_lines_per_commit: float = 0.0
    max_commit_lines_observed: int = 0
    outlier_commits_excluded: int = 0


class AnalyticsCommitInsightsResponse(BaseModel):
    """Response model for GET /api/v1/analytics/commit-insights."""

    max_commit_lines: int | None = None
    summary: CommitChurnSummary
    size_buckets: list[CommitSizeBucketItem]
