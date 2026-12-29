"""Shared filter parsing and centralized commit qualification predicates."""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import ColumnElement, or_

from app.core.config import Settings
from app.core.exceptions import ValidationAppError
from app.domains.commits.models import Commit


@dataclass(frozen=True, slots=True)
class ReportFilterScope:
    """Validated date, developer, and project scope shared by all reporting endpoints."""

    from_date: date
    to_date: date
    start_utc: datetime
    end_utc: datetime
    developer_ids: list[uuid.UUID] | None
    project_ids: list[uuid.UUID] | None
    timezone_name: str
    max_commit_lines: int | None = None

    @property
    def timezone(self) -> ZoneInfo:
        """Return the resolved IANA ZoneInfo instance for this report scope."""
        return ZoneInfo(self.timezone_name)

    @property
    def period_days(self) -> int:
        """Return the inclusive number of local calendar days in this report scope."""
        return (self.to_date - self.from_date).days + 1

    def previous_scope(self) -> "ReportFilterScope":
        """Build the immediately preceding scope of equal length in the same timezone."""
        tz = self.timezone
        prev_to = self.from_date - timedelta(days=1)
        prev_from = prev_to - timedelta(days=self.period_days - 1)
        start_local = datetime.combine(prev_from, time.min, tzinfo=tz)
        end_local = datetime.combine(prev_to + timedelta(days=1), time.min, tzinfo=tz)
        return ReportFilterScope(
            from_date=prev_from,
            to_date=prev_to,
            start_utc=start_local.astimezone(UTC),
            end_utc=end_local.astimezone(UTC),
            developer_ids=self.developer_ids,
            project_ids=self.project_ids,
            timezone_name=self.timezone_name,
            max_commit_lines=self.max_commit_lines,
        )

    @property
    def is_explicitly_empty(self) -> bool:
        """Return True when the caller explicitly selected zero developers or zero projects."""
        return (self.developer_ids is not None and len(self.developer_ids) == 0) or (
            self.project_ids is not None and len(self.project_ids) == 0
        )


def parse_uuid_list_param(raw: str | None, *, field_name: str) -> list[uuid.UUID] | None:
    """Parse a comma-separated UUID query parameter preserving omitted vs explicit empty.

    Args:
        raw: Raw query parameter string, or None when the parameter was omitted.
        field_name: Query parameter name for error reporting.

    Returns:
        None when omitted, empty list when explicitly empty, or deduplicated UUID list.

    Raises:
        ValidationAppError: If any token is not a valid UUID.
    """
    if raw is None:
        return None
    stripped = raw.strip()
    if stripped == "":
        return []

    parsed: list[uuid.UUID] = []
    seen: set[uuid.UUID] = set()
    for part in stripped.split(","):
        token = part.strip()
        if not token:
            continue
        try:
            uid = uuid.UUID(token)
        except ValueError as exc:
            raise ValidationAppError(
                f"Invalid UUID in '{field_name}': {token}",
                code="invalid_uuid",
            ) from exc
        if uid not in seen:
            seen.add(uid)
            parsed.append(uid)
    return parsed


def resolve_report_timezone(
    tz_raw: str | None,
    settings: Settings,
) -> tuple[str, ZoneInfo]:
    """Resolve an optional caller-supplied IANA timezone with server default fallback.

    Args:
        tz_raw: Optional IANA timezone name (for example, `Asia/Kuala_Lumpur` or `UTC`).
        settings: Application settings providing the fallback `reporting_timezone`.

    Returns:
        Tuple of `(timezone_name, ZoneInfo)`.

    Raises:
        ValidationAppError: If `tz_raw` is not a valid IANA timezone identifier.
    """
    if tz_raw is None or tz_raw.strip() == "":
        return settings.reporting_timezone, settings.timezone

    candidate = tz_raw.strip()
    try:
        return candidate, ZoneInfo(candidate)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValidationAppError(
            f"Invalid IANA timezone in 'tz': {candidate}",
            code="invalid_timezone",
        ) from exc


def build_report_filter_scope(
    *,
    from_date: date | None,
    to_date: date | None,
    developer_ids_raw: str | None,
    project_ids_raw: str | None,
    settings: Settings,
    tz_raw: str | None = None,
    max_commit_lines: int | None = None,
) -> ReportFilterScope:
    """Validate and construct a ReportFilterScope with half-open UTC boundaries.

    Defaults to the last 7 inclusive local days when dates are omitted.
    """
    if max_commit_lines is not None and max_commit_lines < 1:
        raise ValidationAppError(
            "'max_commit_lines' must be at least 1",
            code="invalid_max_commit_lines",
        )

    timezone_name, tz = resolve_report_timezone(tz_raw, settings)
    today_local = datetime.now(tz).date()

    resolved_to = to_date or today_local
    resolved_from = from_date or (resolved_to - timedelta(days=6))

    if resolved_from > resolved_to:
        raise ValidationAppError(
            "'from' date must be on or before 'to' date",
            code="invalid_date_range",
        )

    span_days = (resolved_to - resolved_from).days + 1
    if span_days > settings.max_report_days:
        raise ValidationAppError(
            f"Date range cannot exceed {settings.max_report_days} days",
            code="date_range_too_large",
        )

    # Half-open interval [local midnight from_date, local midnight day after to_date) in UTC.
    start_local = datetime.combine(resolved_from, time.min, tzinfo=tz)
    end_local = datetime.combine(resolved_to + timedelta(days=1), time.min, tzinfo=tz)

    return ReportFilterScope(
        from_date=resolved_from,
        to_date=resolved_to,
        start_utc=start_local.astimezone(UTC),
        end_utc=end_local.astimezone(UTC),
        developer_ids=parse_uuid_list_param(developer_ids_raw, field_name="developer_ids"),
        project_ids=parse_uuid_list_param(project_ids_raw, field_name="project_ids"),
        timezone_name=timezone_name,
        max_commit_lines=max_commit_lines,
    )


def build_commit_predicates(
    scope: ReportFilterScope,
    settings: Settings,
    *,
    effective_developer_ids: list[uuid.UUID],
    effective_project_ids: list[uuid.UUID],
    include_max_commit_lines: bool = True,
) -> list[ColumnElement[Any]]:
    """Build the canonical SQLAlchemy WHERE predicates shared across all reports and exports."""
    predicates: list[ColumnElement[Any]] = [
        Commit.stats_complete.is_(True),
        Commit.committed_at >= scope.start_utc,
        Commit.committed_at < scope.end_utc,
        Commit.project_id.in_(effective_project_ids),
    ]

    if settings.exclude_merge_commits:
        predicates.append(Commit.parent_count <= 1)

    if include_max_commit_lines and scope.max_commit_lines is not None:
        predicates.append((Commit.additions + Commit.deletions) <= scope.max_commit_lines)

    if scope.developer_ids is not None:
        predicates.append(Commit.developer_id.in_(effective_developer_ids))
    elif settings.unknown_author_policy == "include_unknown":
        predicates.append(
            or_(
                Commit.developer_id.in_(effective_developer_ids),
                Commit.developer_id.is_(None),
            )
        )
    else:
        predicates.append(Commit.developer_id.in_(effective_developer_ids))

    return predicates
