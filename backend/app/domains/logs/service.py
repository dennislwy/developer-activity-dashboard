"""Service helpers for recording, querying, and pruning system logs."""

import json
import logging
import math
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.exceptions import ValidationAppError
from app.db.base import utc_now
from app.domains.auth.models import User
from app.domains.logs.csv_export import render_system_logs_csv
from app.domains.logs.models import SystemLog
from app.domains.logs.repository import SystemLogRepository
from app.domains.logs.schemas import (
    LogCategory,
    LogLevel,
    LogSource,
    SystemLogItem,
    SystemLogListResponse,
    SystemLogSummaryCounts,
)

logger = logging.getLogger(__name__)


def extract_client_ip(request: Request) -> str | None:
    """Return the originating client IP address from X-Forwarded-For or socket peer."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return None


def format_actor_label(user: User) -> str:
    """Format a consistent display identifier for an acting dashboard user."""
    return f"{user.username} ({user.email})"


def _parse_details(raw_json: str | None) -> dict[str, Any]:
    """Decode stored JSON details text into a dictionary safely."""
    if not raw_json:
        return {}
    try:
        parsed = json.loads(raw_json)
    except ValueError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _to_item(entry: SystemLog) -> SystemLogItem:
    """Convert an ORM SystemLog row into its API response model."""
    return SystemLogItem(
        id=entry.id,
        created_at=entry.created_at,
        level=cast(LogLevel, entry.level),
        category=cast(LogCategory, entry.category),
        event=entry.event,
        message=entry.message,
        actor_user_id=entry.actor_user_id,
        actor_label=entry.actor_label,
        source=cast(LogSource, entry.source),
        request_method=entry.request_method,
        request_path=entry.request_path,
        status_code=entry.status_code,
        ip_address=entry.ip_address,
        details=_parse_details(entry.details_json),
    )


def _resolve_timezone(tz_raw: str | None, settings: Settings) -> ZoneInfo:
    """Resolve an optional IANA timezone name or fall back to the server reporting timezone."""
    if not tz_raw:
        return settings.timezone
    cleaned = tz_raw.strip()
    if not cleaned:
        return settings.timezone
    try:
        return ZoneInfo(cleaned)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValidationAppError(f"Invalid timezone: {cleaned}", code="invalid_timezone") from exc


class SystemLogService:
    """Coordinates system log creation, search/filtering, and retention cleanup."""

    def __init__(self, session: AsyncSession, settings: Settings | None = None) -> None:
        self._session = session
        self._repo = SystemLogRepository(session)
        self._settings = settings

    async def record(
        self,
        *,
        level: LogLevel,
        category: LogCategory,
        event: str,
        message: str,
        source: LogSource = "api",
        actor_user_id: uuid.UUID | None = None,
        actor_label: str | None = None,
        request_method: str | None = None,
        request_path: str | None = None,
        status_code: int | None = None,
        ip_address: str | None = None,
        details: dict[str, Any] | None = None,
        commit: bool = False,
    ) -> SystemLog:
        """Persist a redacted system log entry, optionally committing immediately."""
        entry = await self._repo.create(
            level=level,
            category=category,
            event=event,
            message=message,
            source=source,
            actor_user_id=actor_user_id,
            actor_label=actor_label,
            request_method=request_method,
            request_path=request_path,
            status_code=status_code,
            ip_address=ip_address,
            details=details,
        )
        if commit:
            await self._session.commit()
        return entry

    async def list_logs(
        self,
        *,
        query: str | None = None,
        level: LogLevel | None = None,
        category: LogCategory | None = None,
        source: LogSource | None = None,
        from_date: date | None = None,
        to_date: date | None = None,
        tz_raw: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> SystemLogListResponse:
        """Return paginated system logs filtered by severity, category, source, dates, and text."""
        if from_date is not None and to_date is not None and from_date > to_date:
            raise ValidationAppError("from date must be on or before to date")

        settings = self._settings
        tz = _resolve_timezone(tz_raw, settings) if settings is not None else ZoneInfo("UTC")

        created_from: datetime | None = None
        if from_date is not None:
            created_from = datetime.combine(from_date, time.min, tzinfo=tz).astimezone(UTC)

        created_to: datetime | None = None
        if to_date is not None:
            next_day = to_date + timedelta(days=1)
            created_to = datetime.combine(next_day, time.min, tzinfo=tz).astimezone(UTC)

        items, total, counts = await self._repo.list_logs(
            query=query,
            level=level,
            category=category,
            source=source,
            created_from=created_from,
            created_to=created_to,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size))
        return SystemLogListResponse(
            items=[_to_item(entry) for entry in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            counts=SystemLogSummaryCounts(
                total=counts["INFO"] + counts["WARNING"] + counts["ERROR"],
                info=counts["INFO"],
                warning=counts["WARNING"],
                error=counts["ERROR"],
            ),
        )

    async def export_logs_csv(
        self,
        *,
        query: str | None = None,
        level: LogLevel | None = None,
        category: LogCategory | None = None,
        source: LogSource | None = None,
        from_date: date | None = None,
        to_date: date | None = None,
        tz_raw: str | None = None,
    ) -> str:
        """Export matching system log entries as a formula-safe UTF-8 CSV."""
        if from_date is not None and to_date is not None and from_date > to_date:
            raise ValidationAppError("from date must be on or before to date")

        settings = self._settings
        tz = _resolve_timezone(tz_raw, settings) if settings is not None else ZoneInfo("UTC")

        created_from: datetime | None = None
        if from_date is not None:
            created_from = datetime.combine(from_date, time.min, tzinfo=tz).astimezone(UTC)

        created_to: datetime | None = None
        if to_date is not None:
            next_day = to_date + timedelta(days=1)
            created_to = datetime.combine(next_day, time.min, tzinfo=tz).astimezone(UTC)

        rows = await self._repo.list_logs_for_export(
            query=query,
            level=level,
            category=category,
            source=source,
            created_from=created_from,
            created_to=created_to,
        )
        return render_system_logs_csv(rows, tz=tz)

    async def prune_expired(self, retention_days: int) -> int:
        """Delete system logs older than ``retention_days`` and commit the cleanup."""
        cutoff = utc_now() - timedelta(days=retention_days)
        deleted = await self._repo.delete_older_than(cutoff)
        await self._session.commit()
        return deleted


async def record_system_log_safely(
    session_factory: async_sessionmaker[AsyncSession] | None,
    *,
    level: LogLevel,
    category: LogCategory,
    event: str,
    message: str,
    source: LogSource = "api",
    actor_user_id: uuid.UUID | None = None,
    actor_label: str | None = None,
    request_method: str | None = None,
    request_path: str | None = None,
    status_code: int | None = None,
    ip_address: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Write a system log entry in an isolated session without raising on DB failure."""
    if session_factory is None:
        return
    try:
        async with session_factory() as log_session:
            service = SystemLogService(log_session)
            await service.record(
                level=level,
                category=category,
                event=event,
                message=message,
                source=source,
                actor_user_id=actor_user_id,
                actor_label=actor_label,
                request_method=request_method,
                request_path=request_path,
                status_code=status_code,
                ip_address=ip_address,
                details=details,
                commit=True,
            )
    except Exception:
        logger.debug("Failed to persist system log event '%s'", event, exc_info=True)
