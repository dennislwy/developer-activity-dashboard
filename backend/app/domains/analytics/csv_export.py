"""Formula-safe CSV serialization for analytics summary rollups."""

import csv
import io
import uuid
from zoneinfo import ZoneInfo

from app.db.base import ensure_utc
from app.domains.analytics.schemas import (
    AnalyticsSummaryResponse,
    EntityPeriodDelta,
)
from app.domains.commits.csv_export import sanitize_csv_cell
from app.domains.developers.models import Developer
from app.domains.projects.models import Project

DEVELOPER_SUMMARY_CSV_HEADERS: tuple[str, ...] = (
    "Developer",
    "Role",
    "Commits",
    "Lines added",
    "Lines removed",
    "Total lines",
    "Net lines",
    "Avg lines/commit",
    "Addition %",
    "Contribution %",
    "Active projects",
    "Previous total lines",
    "Lines change %",
)

PROJECT_SUMMARY_CSV_HEADERS: tuple[str, ...] = (
    "Project",
    "Repository",
    "Commits",
    "Lines added",
    "Lines removed",
    "Total lines",
    "Net lines",
    "Avg lines/commit",
    "Addition %",
    "Share %",
    "Active developers",
    "Last activity",
    "Previous total lines",
    "Lines change %",
)


def _format_delta_percent(delta: EntityPeriodDelta | None) -> str:
    """Format an optional period-over-period delta percent for CSV output."""
    if delta is None or delta.total_lines_delta_percent is None:
        return ""
    return f"{delta.total_lines_delta_percent:.1f}%"


def render_developer_summary_csv(
    summary: AnalyticsSummaryResponse,
    developers_by_id: dict[uuid.UUID, Developer],
) -> str:
    """Serialize per-developer summary rollups into a formula-safe UTF-8 CSV string."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    writer.writerow(DEVELOPER_SUMMARY_CSV_HEADERS)

    deltas_by_id = (
        {item.id: item for item in summary.comparison.developers}
        if summary.comparison is not None
        else {}
    )

    for item in summary.developers:
        if item.commits <= 0:
            continue
        dev = developers_by_id.get(item.developer_id)
        name = dev.display_name if dev is not None else str(item.developer_id)
        role = dev.role if dev is not None else ""
        net_lines = item.added - item.removed
        avg_lines = round(item.total_lines / item.commits, 1) if item.commits > 0 else 0.0
        add_pct = round(100.0 * item.added / item.total_lines, 1) if item.total_lines > 0 else 0.0
        delta = deltas_by_id.get(item.developer_id)

        writer.writerow(
            [
                sanitize_csv_cell(name),
                sanitize_csv_cell(role),
                item.commits,
                item.added,
                item.removed,
                item.total_lines,
                net_lines,
                f"{avg_lines:.1f}",
                f"{add_pct:.1f}%",
                f"{item.contribution_percent:.1f}%",
                item.active_projects,
                delta.previous_total_lines if delta is not None else "",
                _format_delta_percent(delta),
            ]
        )

    return buffer.getvalue()


def render_project_summary_csv(
    summary: AnalyticsSummaryResponse,
    projects_by_id: dict[uuid.UUID, Project],
    *,
    tz: ZoneInfo,
) -> str:
    """Serialize per-project summary rollups into a formula-safe UTF-8 CSV string."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    writer.writerow(PROJECT_SUMMARY_CSV_HEADERS)

    deltas_by_id = (
        {item.id: item for item in summary.comparison.projects}
        if summary.comparison is not None
        else {}
    )
    overall_lines = summary.totals.total_lines

    for item in summary.projects:
        if item.commits <= 0:
            continue
        proj = projects_by_id.get(item.project_id)
        name = proj.name if proj is not None else str(item.project_id)
        repo_path = proj.repository_path if proj is not None else ""
        net_lines = item.added - item.removed
        avg_lines = round(item.total_lines / item.commits, 1) if item.commits > 0 else 0.0
        add_pct = round(100.0 * item.added / item.total_lines, 1) if item.total_lines > 0 else 0.0
        share_pct = round(100.0 * item.total_lines / overall_lines, 1) if overall_lines > 0 else 0.0
        last_activity = (
            ensure_utc(item.last_activity_at).astimezone(tz).strftime("%Y-%m-%d %H:%M")
            if item.last_activity_at is not None
            else ""
        )
        delta = deltas_by_id.get(item.project_id)

        writer.writerow(
            [
                sanitize_csv_cell(name),
                sanitize_csv_cell(repo_path),
                item.commits,
                item.added,
                item.removed,
                item.total_lines,
                net_lines,
                f"{avg_lines:.1f}",
                f"{add_pct:.1f}%",
                f"{share_pct:.1f}%",
                item.active_developers,
                last_activity,
                delta.previous_total_lines if delta is not None else "",
                _format_delta_percent(delta),
            ]
        )

    return buffer.getvalue()
