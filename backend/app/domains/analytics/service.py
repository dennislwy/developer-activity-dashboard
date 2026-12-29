"""Analytics business logic computing summaries, matrices, and zero-filled daily trends."""

import uuid
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.domains.analytics.csv_export import (
    render_developer_summary_csv,
    render_project_summary_csv,
)
from app.domains.analytics.filters import ReportFilterScope, build_commit_predicates
from app.domains.analytics.languages import classify_file_language, extract_directory_bucket
from app.domains.analytics.repository import AnalyticsRepository
from app.domains.analytics.schemas import (
    AnalyticsBreakdownResponse,
    AnalyticsCommitInsightsResponse,
    AnalyticsDailyResponse,
    AnalyticsFileInsightsResponse,
    AnalyticsSummaryComparison,
    AnalyticsSummaryResponse,
    AnalyticsTimeDistributionResponse,
    AnalyticsTotals,
    AnalyticsTotalsDelta,
    BreakdownItem,
    CommitChurnSummary,
    CommitSizeBucketItem,
    DailyBucketItem,
    DailySeriesItem,
    DeveloperSummaryItem,
    DirectoryHotspotItem,
    EntityPeriodDelta,
    FileHotspotItem,
    HotspotContributorItem,
    HourBucketItem,
    LanguageSummaryItem,
    MetricDelta,
    ProjectSummaryItem,
    WeekdayBucketItem,
)

_WEEKDAY_LABELS: tuple[str, ...] = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

CommitSizeKey = Literal["xs", "s", "m", "l", "xl"]

_COMMIT_SIZE_BUCKETS: tuple[tuple[CommitSizeKey, str, str, int | None], ...] = (
    ("xs", "Tiny", "0–10 lines", 10),
    ("s", "Small", "11–50 lines", 50),
    ("m", "Medium", "51–200 lines", 200),
    ("l", "Large", "201–500 lines", 500),
    ("xl", "Extra large", "501+ lines", None),
)


def _compute_delta_percent(current: int, previous: int) -> float | None:
    """Compute percent change from previous to current (None when previous is 0 and current > 0)."""
    if previous == 0:
        return 0.0 if current == 0 else None
    return round(100.0 * (current - previous) / previous, 1)


def _build_metric_delta(current: int, previous: int) -> MetricDelta:
    """Construct a MetricDelta with absolute diff and optional percent change."""
    return MetricDelta(
        current=current,
        previous=previous,
        diff=current - previous,
        percent=_compute_delta_percent(current, previous),
    )


def _percentile(sorted_values: list[int], ratio: float) -> float:
    """Compute an interpolated percentile (0..1) over a non-empty sorted integer sequence."""
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return float(sorted_values[0])
    pos = (len(sorted_values) - 1) * ratio
    low = int(pos)
    high = min(low + 1, len(sorted_values) - 1)
    frac = pos - low
    return round(sorted_values[low] + (sorted_values[high] - sorted_values[low]) * frac, 1)


def _classify_commit_size(total_lines: int) -> Literal["xs", "s", "m", "l", "xl"]:
    """Return the commit size bucket key for a given total line count."""
    for key, _label, _range_label, upper_bound in _COMMIT_SIZE_BUCKETS:
        if upper_bound is None or total_lines <= upper_bound:
            return key
    return "xl"


@dataclass(slots=True)
class _LanguageAcc:
    """Mutable accumulator for language/file-type aggregation."""

    color: str
    extensions: set[str] = field(default_factory=set)
    added: int = 0
    removed: int = 0
    commits: set[uuid.UUID] = field(default_factory=set)
    files: set[tuple[uuid.UUID, str]] = field(default_factory=set)


@dataclass(slots=True)
class _FileHotspotAcc:
    """Mutable accumulator for per-file hotspot aggregation."""

    project_name: str
    repository_path: str
    directory: str
    language: str
    language_color: str
    added: int = 0
    removed: int = 0
    commits: set[uuid.UUID] = field(default_factory=set)
    developers: set[uuid.UUID] = field(default_factory=set)
    developer_lines: dict[uuid.UUID, int] = field(default_factory=dict)
    developer_commits: dict[uuid.UUID, set[uuid.UUID]] = field(default_factory=dict)


@dataclass(slots=True)
class _DirectoryHotspotAcc:
    """Mutable accumulator for per-directory hotspot aggregation."""

    project_name: str
    added: int = 0
    removed: int = 0
    commits: set[uuid.UUID] = field(default_factory=set)
    files: set[str] = field(default_factory=set)
    developers: set[uuid.UUID] = field(default_factory=set)
    developer_lines: dict[uuid.UUID, int] = field(default_factory=dict)
    developer_commits: dict[uuid.UUID, set[uuid.UUID]] = field(default_factory=dict)


def _build_hotspot_contributors(
    developer_lines: dict[uuid.UUID, int],
    developer_commits: dict[uuid.UUID, set[uuid.UUID]],
) -> list[HotspotContributorItem]:
    """Build ordered contributor summaries for a hotspot file or directory."""
    items = [
        HotspotContributorItem(
            developer_id=dev_id,
            total_lines=developer_lines.get(dev_id, 0),
            commits=len(commit_ids),
        )
        for dev_id, commit_ids in developer_commits.items()
    ]
    items.sort(key=lambda item: (-item.total_lines, -item.commits, str(item.developer_id)))
    return items


class AnalyticsService:
    """Computes reconciled KPIs, breakdowns, and daily activity series."""

    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._repo = AnalyticsRepository(session)
        self._settings = settings

    async def get_summary(
        self,
        scope: ReportFilterScope,
        *,
        compare: bool = True,
    ) -> AnalyticsSummaryResponse:
        """Compute overall KPIs plus per-developer and per-project totals."""
        prev_scope = scope.previous_scope() if compare else None
        if scope.is_explicitly_empty:
            empty_totals = AnalyticsTotals()
            empty_comparison = (
                AnalyticsSummaryComparison(
                    previous_from=prev_scope.from_date,
                    previous_to=prev_scope.to_date,
                    period_days=scope.period_days,
                    previous_totals=empty_totals,
                    deltas=AnalyticsTotalsDelta(
                        added=_build_metric_delta(0, 0),
                        removed=_build_metric_delta(0, 0),
                        total_lines=_build_metric_delta(0, 0),
                        commits=_build_metric_delta(0, 0),
                        active_projects=_build_metric_delta(0, 0),
                        active_developers=_build_metric_delta(0, 0),
                    ),
                    developers=[],
                    projects=[],
                )
                if prev_scope is not None
                else None
            )
            return AnalyticsSummaryResponse(
                from_date=scope.from_date,
                to_date=scope.to_date,
                timezone=scope.timezone_name,
                totals=empty_totals,
                developers=[],
                projects=[],
                data_as_of=None,
                comparison=empty_comparison,
            )

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        data_as_of = await self._repo.get_latest_sync_timestamp(proj_ids)

        if not dev_ids or not proj_ids:
            empty_totals = AnalyticsTotals()
            empty_comparison = (
                AnalyticsSummaryComparison(
                    previous_from=prev_scope.from_date,
                    previous_to=prev_scope.to_date,
                    period_days=scope.period_days,
                    previous_totals=empty_totals,
                    deltas=AnalyticsTotalsDelta(
                        added=_build_metric_delta(0, 0),
                        removed=_build_metric_delta(0, 0),
                        total_lines=_build_metric_delta(0, 0),
                        commits=_build_metric_delta(0, 0),
                        active_projects=_build_metric_delta(0, 0),
                        active_developers=_build_metric_delta(0, 0),
                    ),
                    developers=[],
                    projects=[],
                )
                if prev_scope is not None
                else None
            )
            return AnalyticsSummaryResponse(
                from_date=scope.from_date,
                to_date=scope.to_date,
                timezone=scope.timezone_name,
                totals=empty_totals,
                developers=[DeveloperSummaryItem(developer_id=d) for d in dev_ids],
                projects=[ProjectSummaryItem(project_id=p) for p in proj_ids],
                data_as_of=data_as_of,
                comparison=empty_comparison,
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

        comparison: AnalyticsSummaryComparison | None = None
        if prev_scope is not None:
            prev_predicates = build_commit_predicates(
                prev_scope,
                self._settings,
                effective_developer_ids=dev_ids,
                effective_project_ids=proj_ids,
            )
            (
                prev_added,
                prev_removed,
                prev_commits,
                prev_active_projects,
                prev_active_developers,
            ) = await self._repo.aggregate_totals(prev_predicates)
            prev_total_lines = prev_added + prev_removed
            prev_dev_stats = await self._repo.aggregate_by_developer(prev_predicates)
            prev_proj_stats = await self._repo.aggregate_by_project(prev_predicates)

            dev_deltas: list[EntityPeriodDelta] = []
            for dev_item in dev_items:
                p_d_added, p_d_removed, p_d_commits, _ = prev_dev_stats.get(
                    dev_item.developer_id, (0, 0, 0, 0)
                )
                p_d_total = p_d_added + p_d_removed
                dev_deltas.append(
                    EntityPeriodDelta(
                        id=dev_item.developer_id,
                        previous_total_lines=p_d_total,
                        previous_commits=p_d_commits,
                        total_lines_diff=dev_item.total_lines - p_d_total,
                        total_lines_delta_percent=_compute_delta_percent(
                            dev_item.total_lines, p_d_total
                        ),
                        commits_diff=dev_item.commits - p_d_commits,
                        commits_delta_percent=_compute_delta_percent(dev_item.commits, p_d_commits),
                    )
                )

            proj_deltas: list[EntityPeriodDelta] = []
            for proj_item in proj_items:
                p_p_added, p_p_removed, p_p_commits, _, _ = prev_proj_stats.get(
                    proj_item.project_id, (0, 0, 0, 0, None)
                )
                p_p_total = p_p_added + p_p_removed
                proj_deltas.append(
                    EntityPeriodDelta(
                        id=proj_item.project_id,
                        previous_total_lines=p_p_total,
                        previous_commits=p_p_commits,
                        total_lines_diff=proj_item.total_lines - p_p_total,
                        total_lines_delta_percent=_compute_delta_percent(
                            proj_item.total_lines, p_p_total
                        ),
                        commits_diff=proj_item.commits - p_p_commits,
                        commits_delta_percent=_compute_delta_percent(
                            proj_item.commits, p_p_commits
                        ),
                    )
                )

            comparison = AnalyticsSummaryComparison(
                previous_from=prev_scope.from_date,
                previous_to=prev_scope.to_date,
                period_days=scope.period_days,
                previous_totals=AnalyticsTotals(
                    added=prev_added,
                    removed=prev_removed,
                    total_lines=prev_total_lines,
                    commits=prev_commits,
                    active_projects=prev_active_projects,
                    active_developers=prev_active_developers,
                ),
                deltas=AnalyticsTotalsDelta(
                    added=_build_metric_delta(added, prev_added),
                    removed=_build_metric_delta(removed, prev_removed),
                    total_lines=_build_metric_delta(total_lines, prev_total_lines),
                    commits=_build_metric_delta(commits, prev_commits),
                    active_projects=_build_metric_delta(active_projects, prev_active_projects),
                    active_developers=_build_metric_delta(
                        active_developers, prev_active_developers
                    ),
                ),
                developers=dev_deltas,
                projects=proj_deltas,
            )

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
            comparison=comparison,
        )

    async def export_summary_csv(
        self,
        scope: ReportFilterScope,
        *,
        group_by: Literal["developer", "project"] = "developer",
        compare: bool = True,
    ) -> str:
        """Render per-developer or per-project summary rollups as formula-safe CSV."""
        summary = await self.get_summary(scope, compare=compare)
        if group_by == "developer":
            dev_ids = [item.developer_id for item in summary.developers if item.commits > 0]
            developers_map = await self._repo.get_developers_map(dev_ids)
            return render_developer_summary_csv(summary, developers_map)

        proj_ids = [item.project_id for item in summary.projects if item.commits > 0]
        projects_map = await self._repo.get_projects_map(proj_ids)
        return render_project_summary_csv(summary, projects_map, tz=scope.timezone)

    async def get_file_insights(
        self,
        scope: ReportFilterScope,
        *,
        hotspot_limit: int = 15,
    ) -> AnalyticsFileInsightsResponse:
        """Aggregate language/file-type breakdown and top file/directory hotspots."""
        if scope.is_explicitly_empty:
            return AnalyticsFileInsightsResponse(
                indexed_commits=0,
                total_commits=0,
                total_file_lines=0,
                languages=[],
                hotspots=[],
                directories=[],
            )

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        if not dev_ids or not proj_ids:
            return AnalyticsFileInsightsResponse(
                indexed_commits=0,
                total_commits=0,
                total_file_lines=0,
                languages=[],
                hotspots=[],
                directories=[],
            )

        predicates = build_commit_predicates(
            scope,
            self._settings,
            effective_developer_ids=dev_ids,
            effective_project_ids=proj_ids,
        )
        indexed_commits, total_commits = await self._repo.count_indexed_and_total_commits(
            predicates
        )
        rows = await self._repo.list_non_excluded_commit_files(predicates)

        lang_acc: dict[str, _LanguageAcc] = {}
        file_acc: dict[tuple[uuid.UUID, str], _FileHotspotAcc] = {}
        dir_acc: dict[tuple[uuid.UUID, str], _DirectoryHotspotAcc] = {}
        total_file_lines = 0

        for (
            commit_id,
            project_id,
            project_name,
            repo_path,
            developer_id,
            file_path,
            additions,
            deletions,
        ) in rows:
            line_sum = additions + deletions
            total_file_lines += line_sum
            lang_name, ext_tag, lang_color = classify_file_language(file_path)
            directory = extract_directory_bucket(file_path)

            lang_entry = lang_acc.get(lang_name)
            if lang_entry is None:
                lang_entry = _LanguageAcc(color=lang_color)
                lang_acc[lang_name] = lang_entry
            lang_entry.added += additions
            lang_entry.removed += deletions
            lang_entry.extensions.add(ext_tag)
            lang_entry.commits.add(commit_id)
            lang_entry.files.add((project_id, file_path))

            file_key = (project_id, file_path)
            file_entry = file_acc.get(file_key)
            if file_entry is None:
                file_entry = _FileHotspotAcc(
                    project_name=project_name,
                    repository_path=repo_path,
                    directory=directory,
                    language=lang_name,
                    language_color=lang_color,
                )
                file_acc[file_key] = file_entry
            file_entry.added += additions
            file_entry.removed += deletions
            file_entry.commits.add(commit_id)
            if developer_id is not None:
                file_entry.developers.add(developer_id)
                file_entry.developer_lines[developer_id] = (
                    file_entry.developer_lines.get(developer_id, 0) + line_sum
                )
                file_entry.developer_commits.setdefault(developer_id, set()).add(commit_id)

            dir_key = (project_id, directory)
            dir_entry = dir_acc.get(dir_key)
            if dir_entry is None:
                dir_entry = _DirectoryHotspotAcc(project_name=project_name)
                dir_acc[dir_key] = dir_entry
            dir_entry.added += additions
            dir_entry.removed += deletions
            dir_entry.commits.add(commit_id)
            dir_entry.files.add(file_path)
            if developer_id is not None:
                dir_entry.developers.add(developer_id)
                dir_entry.developer_lines[developer_id] = (
                    dir_entry.developer_lines.get(developer_id, 0) + line_sum
                )
                dir_entry.developer_commits.setdefault(developer_id, set()).add(commit_id)

        languages: list[LanguageSummaryItem] = []
        for lang_name, lang_item in lang_acc.items():
            l_total = lang_item.added + lang_item.removed
            share_pct = (
                round(100.0 * l_total / total_file_lines, 1) if total_file_lines > 0 else 0.0
            )
            languages.append(
                LanguageSummaryItem(
                    language=lang_name,
                    extensions=sorted(lang_item.extensions),
                    color=lang_item.color,
                    added=lang_item.added,
                    removed=lang_item.removed,
                    total_lines=l_total,
                    commits=len(lang_item.commits),
                    files_count=len(lang_item.files),
                    share_percent=share_pct,
                )
            )
        languages.sort(key=lambda item: (-item.total_lines, -item.commits, item.language.lower()))

        hotspots: list[FileHotspotItem] = []
        for (project_id, file_path), file_item in file_acc.items():
            hotspots.append(
                FileHotspotItem(
                    project_id=project_id,
                    project_name=file_item.project_name,
                    repository_path=file_item.repository_path,
                    file_path=file_path,
                    directory=file_item.directory,
                    language=file_item.language,
                    language_color=file_item.language_color,
                    added=file_item.added,
                    removed=file_item.removed,
                    total_lines=file_item.added + file_item.removed,
                    commits=len(file_item.commits),
                    active_developers=len(file_item.developers),
                    contributors=_build_hotspot_contributors(
                        file_item.developer_lines, file_item.developer_commits
                    ),
                )
            )
        hotspots.sort(key=lambda item: (-item.total_lines, -item.commits, item.file_path.lower()))
        hotspots = hotspots[:hotspot_limit]

        directories: list[DirectoryHotspotItem] = []
        for (project_id, directory), dir_item in dir_acc.items():
            directories.append(
                DirectoryHotspotItem(
                    project_id=project_id,
                    project_name=dir_item.project_name,
                    directory=directory,
                    added=dir_item.added,
                    removed=dir_item.removed,
                    total_lines=dir_item.added + dir_item.removed,
                    commits=len(dir_item.commits),
                    files_count=len(dir_item.files),
                    active_developers=len(dir_item.developers),
                    contributors=_build_hotspot_contributors(
                        dir_item.developer_lines, dir_item.developer_commits
                    ),
                )
            )
        directories.sort(
            key=lambda item: (-item.total_lines, -item.commits, item.directory.lower())
        )
        directories = directories[:hotspot_limit]

        return AnalyticsFileInsightsResponse(
            indexed_commits=indexed_commits,
            total_commits=total_commits,
            total_file_lines=total_file_lines,
            languages=languages,
            hotspots=hotspots,
            directories=directories,
        )

    async def get_commit_insights(
        self, scope: ReportFilterScope
    ) -> AnalyticsCommitInsightsResponse:
        """Compute commit size buckets, percentile statistics, and additions-vs-deletions churn."""
        empty_buckets = [
            CommitSizeBucketItem(key=key, label=label, range_label=range_label)
            for key, label, range_label, _ in _COMMIT_SIZE_BUCKETS
        ]
        if scope.is_explicitly_empty:
            return AnalyticsCommitInsightsResponse(
                max_commit_lines=scope.max_commit_lines,
                summary=CommitChurnSummary(),
                size_buckets=empty_buckets,
            )

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        if not dev_ids or not proj_ids:
            return AnalyticsCommitInsightsResponse(
                max_commit_lines=scope.max_commit_lines,
                summary=CommitChurnSummary(),
                size_buckets=empty_buckets,
            )

        predicates = build_commit_predicates(
            scope,
            self._settings,
            effective_developer_ids=dev_ids,
            effective_project_ids=proj_ids,
        )
        line_facts = await self._repo.list_commit_line_facts(predicates)

        outlier_commits_excluded = 0
        if scope.max_commit_lines is not None:
            base_predicates = build_commit_predicates(
                scope,
                self._settings,
                effective_developer_ids=dev_ids,
                effective_project_ids=proj_ids,
                include_max_commit_lines=False,
            )
            outlier_commits_excluded = await self._repo.count_outlier_commits(
                base_predicates,
                max_commit_lines=scope.max_commit_lines,
            )

        bucket_acc: dict[Literal["xs", "s", "m", "l", "xl"], list[int]] = {
            key: [0, 0, 0] for key, _, _, _ in _COMMIT_SIZE_BUCKETS
        }
        sizes: list[int] = []
        total_added = 0
        total_removed = 0

        for added, removed in line_facts:
            commit_total = added + removed
            sizes.append(commit_total)
            total_added += added
            total_removed += removed
            b_key = _classify_commit_size(commit_total)
            b_counts = bucket_acc[b_key]
            b_counts[0] += 1
            b_counts[1] += added
            b_counts[2] += removed

        total_commits = len(sizes)
        total_lines = total_added + total_removed
        sizes.sort()

        size_buckets = [
            CommitSizeBucketItem(
                key=key,
                label=label,
                range_label=range_label,
                commits=bucket_acc[key][0],
                added=bucket_acc[key][1],
                removed=bucket_acc[key][2],
                total_lines=bucket_acc[key][1] + bucket_acc[key][2],
                percent_commits=(
                    round(100.0 * bucket_acc[key][0] / total_commits, 1)
                    if total_commits > 0
                    else 0.0
                ),
            )
            for key, label, range_label, _ in _COMMIT_SIZE_BUCKETS
        ]

        summary = CommitChurnSummary(
            total_commits=total_commits,
            added=total_added,
            removed=total_removed,
            total_lines=total_lines,
            net_lines=total_added - total_removed,
            addition_ratio_percent=(
                round(100.0 * total_added / total_lines, 1) if total_lines > 0 else 0.0
            ),
            deletion_ratio_percent=(
                round(100.0 * total_removed / total_lines, 1) if total_lines > 0 else 0.0
            ),
            avg_lines_per_commit=(
                round(total_lines / total_commits, 1) if total_commits > 0 else 0.0
            ),
            median_lines_per_commit=_percentile(sizes, 0.5),
            p90_lines_per_commit=_percentile(sizes, 0.9),
            max_commit_lines_observed=sizes[-1] if sizes else 0,
            outlier_commits_excluded=outlier_commits_excluded,
        )

        return AnalyticsCommitInsightsResponse(
            max_commit_lines=scope.max_commit_lines,
            summary=summary,
            size_buckets=size_buckets,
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

        buckets: dict[tuple[date, uuid.UUID], tuple[int, int, int]] = {}
        if dev_ids and proj_ids:
            predicates = build_commit_predicates(
                scope,
                self._settings,
                effective_developer_ids=dev_ids,
                effective_project_ids=proj_ids,
            )
            if scope.timezone_name == self._settings.reporting_timezone:
                buckets = await self._repo.aggregate_daily(predicates, stack_by=stack_by)
            else:
                facts = await self._repo.list_commit_time_facts(predicates, stack_by=stack_by)
                tz = scope.timezone
                daily_acc: dict[tuple[date, uuid.UUID], list[int]] = {}
                for committed_at, entity_id, additions, deletions in facts:
                    local_day = committed_at.astimezone(tz).date()
                    key = (local_day, entity_id)
                    counts = daily_acc.get(key)
                    if counts is None:
                        daily_acc[key] = [additions, deletions, 1]
                    else:
                        counts[0] += additions
                        counts[1] += deletions
                        counts[2] += 1
                buckets = {k: (v[0], v[1], v[2]) for k, v in daily_acc.items()}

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

    async def get_time_distribution(
        self,
        scope: ReportFilterScope,
        *,
        stack_by: Literal["developer", "project"] = "developer",
    ) -> AnalyticsTimeDistributionResponse:
        """Compute weekday (Mon-Sun) and hour (00-23) stacked distributions in reporting TZ."""
        if scope.is_explicitly_empty:
            return AnalyticsTimeDistributionResponse(
                stack_by=stack_by,
                timezone=scope.timezone_name,
                weekdays=[
                    WeekdayBucketItem(
                        weekday_index=idx,
                        weekday=label,
                        total_lines=0,
                        commits=0,
                        series=[],
                    )
                    for idx, label in enumerate(_WEEKDAY_LABELS)
                ],
                hours=[
                    HourBucketItem(
                        hour=hour,
                        label=f"{hour:02d}:00",
                        total_lines=0,
                        commits=0,
                        series=[],
                    )
                    for hour in range(24)
                ],
            )

        dev_ids = await self._repo.resolve_active_developer_ids(scope.developer_ids)
        proj_ids = await self._repo.resolve_active_project_ids(scope.project_ids)
        series_ids = dev_ids if stack_by == "developer" else proj_ids

        weekday_acc: dict[tuple[int, uuid.UUID], list[int]] = {}
        hour_acc: dict[tuple[int, uuid.UUID], list[int]] = {}

        if dev_ids and proj_ids:
            predicates = build_commit_predicates(
                scope,
                self._settings,
                effective_developer_ids=dev_ids,
                effective_project_ids=proj_ids,
            )
            facts = await self._repo.list_commit_time_facts(predicates, stack_by=stack_by)
            tz = scope.timezone
            # Convert UTC timestamps in Python via ZoneInfo so SQLite and PostgreSQL
            # produce identical IANA-timezone weekday and hour buckets.
            for committed_at, entity_id, additions, deletions in facts:
                local_dt = committed_at.astimezone(tz)
                wd_key = (local_dt.weekday(), entity_id)
                wd_counts = weekday_acc.get(wd_key)
                if wd_counts is None:
                    weekday_acc[wd_key] = [additions, deletions, 1]
                else:
                    wd_counts[0] += additions
                    wd_counts[1] += deletions
                    wd_counts[2] += 1

                hr_key = (local_dt.hour, entity_id)
                hr_counts = hour_acc.get(hr_key)
                if hr_counts is None:
                    hour_acc[hr_key] = [additions, deletions, 1]
                else:
                    hr_counts[0] += additions
                    hr_counts[1] += deletions
                    hr_counts[2] += 1

        weekdays: list[WeekdayBucketItem] = []
        for idx, label in enumerate(_WEEKDAY_LABELS):
            series: list[DailySeriesItem] = []
            bucket_lines = 0
            bucket_commits = 0
            for entity_id in series_ids:
                counts = weekday_acc.get((idx, entity_id))
                added = counts[0] if counts else 0
                removed = counts[1] if counts else 0
                commits = counts[2] if counts else 0
                total = added + removed
                bucket_lines += total
                bucket_commits += commits
                series.append(
                    DailySeriesItem(
                        id=entity_id,
                        added=added,
                        removed=removed,
                        total_lines=total,
                        commits=commits,
                    )
                )
            weekdays.append(
                WeekdayBucketItem(
                    weekday_index=idx,
                    weekday=label,
                    total_lines=bucket_lines,
                    commits=bucket_commits,
                    series=series,
                )
            )

        hours: list[HourBucketItem] = []
        for hour in range(24):
            series = []
            bucket_lines = 0
            bucket_commits = 0
            for entity_id in series_ids:
                counts = hour_acc.get((hour, entity_id))
                added = counts[0] if counts else 0
                removed = counts[1] if counts else 0
                commits = counts[2] if counts else 0
                total = added + removed
                bucket_lines += total
                bucket_commits += commits
                series.append(
                    DailySeriesItem(
                        id=entity_id,
                        added=added,
                        removed=removed,
                        total_lines=total,
                        commits=commits,
                    )
                )
            hours.append(
                HourBucketItem(
                    hour=hour,
                    label=f"{hour:02d}:00",
                    total_lines=bucket_lines,
                    commits=bucket_commits,
                    series=series,
                )
            )

        return AnalyticsTimeDistributionResponse(
            stack_by=stack_by,
            timezone=scope.timezone_name,
            weekdays=weekdays,
            hours=hours,
        )
