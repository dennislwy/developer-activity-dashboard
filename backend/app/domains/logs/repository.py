"""Database repository for persisting, filtering, and pruning system logs."""

import json
import uuid
from datetime import datetime
from typing import Any, cast

from sqlalchemy import ColumnElement, delete, func, or_, select
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import redact_secrets
from app.db.base import utc_now
from app.domains.logs.models import SystemLog


def _serialize_details(details: dict[str, Any] | None) -> str | None:
    """Serialize and secret-redact structured details as JSON text."""
    if not details:
        return None
    raw = json.dumps(details, default=str, ensure_ascii=False)
    return redact_secrets(raw)


class SystemLogRepository:
    """Portable SQLite/PostgreSQL repository for system log records."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(
        self,
        *,
        level: str,
        category: str,
        event: str,
        message: str,
        source: str = "api",
        actor_user_id: uuid.UUID | None = None,
        actor_label: str | None = None,
        request_method: str | None = None,
        request_path: str | None = None,
        status_code: int | None = None,
        ip_address: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> SystemLog:
        """Stage a new redacted SystemLog row in the current session."""
        entry = SystemLog(
            created_at=utc_now(),
            level=level,
            category=category,
            event=event,
            message=redact_secrets(message),
            actor_user_id=actor_user_id,
            actor_label=redact_secrets(actor_label) if actor_label is not None else None,
            source=source,
            request_method=request_method,
            request_path=request_path,
            status_code=status_code,
            ip_address=ip_address,
            details_json=_serialize_details(details),
        )
        self._session.add(entry)
        return entry

    def _build_base_predicates(
        self,
        *,
        query: str | None = None,
        category: str | None = None,
        source: str | None = None,
        created_from: datetime | None = None,
        created_to: datetime | None = None,
    ) -> list[ColumnElement[bool]]:
        """Build shared non-level SQLAlchemy WHERE predicates for system log queries."""
        base_predicates: list[ColumnElement[bool]] = []
        if category:
            base_predicates.append(SystemLog.category == category)
        if source:
            base_predicates.append(SystemLog.source == source)
        if created_from is not None:
            base_predicates.append(SystemLog.created_at >= created_from)
        if created_to is not None:
            base_predicates.append(SystemLog.created_at < created_to)
        if query:
            needle = query.strip().casefold()
            if needle:
                base_predicates.append(
                    or_(
                        func.lower(SystemLog.message).contains(needle, autoescape=True),
                        func.lower(SystemLog.event).contains(needle, autoescape=True),
                        func.lower(func.coalesce(SystemLog.actor_label, "")).contains(
                            needle, autoescape=True
                        ),
                        func.lower(func.coalesce(SystemLog.request_path, "")).contains(
                            needle, autoescape=True
                        ),
                        func.lower(func.coalesce(SystemLog.details_json, "")).contains(
                            needle, autoescape=True
                        ),
                    )
                )
        return base_predicates

    async def list_logs(
        self,
        *,
        query: str | None = None,
        level: str | None = None,
        category: str | None = None,
        source: str | None = None,
        created_from: datetime | None = None,
        created_to: datetime | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[SystemLog], int, dict[str, int]]:
        """Query paginated system logs alongside severity counts for non-level filters."""
        base_predicates = self._build_base_predicates(
            query=query,
            category=category,
            source=source,
            created_from=created_from,
            created_to=created_to,
        )

        count_stmt = select(SystemLog.level, func.count(SystemLog.id)).group_by(SystemLog.level)
        if base_predicates:
            count_stmt = count_stmt.where(*base_predicates)
        count_rows = (await self._session.execute(count_stmt)).all()
        counts = {"INFO": 0, "WARNING": 0, "ERROR": 0}
        for row_level, row_count in count_rows:
            if row_level in counts:
                counts[row_level] = int(row_count)

        row_predicates = list(base_predicates)
        if level:
            row_predicates.append(SystemLog.level == level)

        total_stmt = select(func.count(SystemLog.id))
        if row_predicates:
            total_stmt = total_stmt.where(*row_predicates)
        total = int((await self._session.execute(total_stmt)).scalar_one())

        offset = (page - 1) * page_size
        items_stmt = (
            select(SystemLog)
            .order_by(SystemLog.created_at.desc(), SystemLog.id.desc())
            .offset(offset)
            .limit(page_size)
        )
        if row_predicates:
            items_stmt = items_stmt.where(*row_predicates)
        items = list((await self._session.execute(items_stmt)).scalars().all())
        return items, total, counts

    async def list_logs_for_export(
        self,
        *,
        query: str | None = None,
        level: str | None = None,
        category: str | None = None,
        source: str | None = None,
        created_from: datetime | None = None,
        created_to: datetime | None = None,
        limit: int = 50_000,
    ) -> list[SystemLog]:
        """Return matching system logs ordered newest-first for CSV export."""
        predicates = self._build_base_predicates(
            query=query,
            category=category,
            source=source,
            created_from=created_from,
            created_to=created_to,
        )
        if level:
            predicates.append(SystemLog.level == level)

        stmt = (
            select(SystemLog)
            .order_by(SystemLog.created_at.desc(), SystemLog.id.desc())
            .limit(limit)
        )
        if predicates:
            stmt = stmt.where(*predicates)
        return list((await self._session.execute(stmt)).scalars().all())

    async def delete_older_than(self, cutoff: datetime) -> int:
        """Delete system log rows strictly older than the given UTC cutoff."""
        stmt = delete(SystemLog).where(SystemLog.created_at < cutoff)
        result = cast(CursorResult[Any], await self._session.execute(stmt))
        return int(result.rowcount or 0)
