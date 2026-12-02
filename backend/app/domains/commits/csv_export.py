"""CSV serialization with spreadsheet formula-injection neutralization."""

import csv
import io
from collections.abc import Iterable
from zoneinfo import ZoneInfo

from app.db.base import ensure_utc
from app.domains.commits.models import Commit
from app.domains.developers.models import Developer
from app.domains.projects.models import Project

CSV_HEADERS: tuple[str, ...] = (
    "Date",
    "Time",
    "Project",
    "Repository",
    "Developer",
    "Commit",
    "Message",
    "Branches",
    "Lines added",
    "Lines removed",
    "Total lines",
)

_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: str) -> str:
    """Neutralize leading spreadsheet formula characters to prevent CSV injection."""
    if value and value.startswith(_FORMULA_PREFIXES):
        return f"'{value}"
    return value


def render_commits_csv(
    rows: Iterable[tuple[Commit, Project, Developer | None]],
    *,
    tz: ZoneInfo,
) -> str:
    """Serialize matching commits into an RFC 4180 CSV string in the reporting timezone."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    writer.writerow(CSV_HEADERS)

    for commit, project, developer in rows:
        local_dt = ensure_utc(commit.committed_at).astimezone(tz)
        branch_names = ", ".join(sorted(branch.branch_name for branch in commit.branches))
        developer_label = developer.display_name if developer is not None else commit.author_name
        writer.writerow(
            [
                local_dt.strftime("%Y-%m-%d"),
                local_dt.strftime("%H:%M"),
                sanitize_csv_cell(project.name),
                sanitize_csv_cell(project.repository_path),
                sanitize_csv_cell(developer_label),
                commit.sha,
                sanitize_csv_cell(commit.message.replace("\r\n", "\n").strip()),
                sanitize_csv_cell(branch_names),
                commit.additions,
                commit.deletions,
                commit.additions + commit.deletions,
            ]
        )

    return buffer.getvalue()
