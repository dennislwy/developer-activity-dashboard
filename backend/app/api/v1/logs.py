"""Admin-only system log query endpoints."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import AppSettings, CurrentAdmin, DbSession
from app.domains.logs.schemas import (
    LogCategory,
    LogLevel,
    LogSource,
    SystemLogListResponse,
)
from app.domains.logs.service import SystemLogService

router = APIRouter(prefix="/system/logs", tags=["system-logs"])


@router.get("", response_model=SystemLogListResponse)
async def list_system_logs(
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    q: Annotated[str | None, Query(max_length=200)] = None,
    level: Annotated[LogLevel | None, Query()] = None,
    category: Annotated[LogCategory | None, Query()] = None,
    source: Annotated[LogSource | None, Query()] = None,
    from_date: Annotated[date | None, Query(alias="from")] = None,
    to_date: Annotated[date | None, Query(alias="to")] = None,
    tz: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> SystemLogListResponse:
    """Return searchable, filterable, paginated system logs (admin only)."""
    service = SystemLogService(session, settings)
    return await service.list_logs(
        query=q,
        level=level,
        category=category,
        source=source,
        from_date=from_date,
        to_date=to_date,
        tz_raw=tz,
        page=page,
        page_size=page_size,
    )
