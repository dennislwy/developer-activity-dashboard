"""Health check endpoint."""

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import text

from app.api.deps import AppSettings, DbSession

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    """Service liveness and database connectivity status."""

    status: str
    database: str
    timezone: str


@router.get("/healthz", response_model=HealthResponse)
async def healthz(session: DbSession, settings: AppSettings) -> HealthResponse:
    """Verify service readiness and database connectivity."""
    await session.execute(text("SELECT 1"))
    db_backend = "sqlite" if settings.is_sqlite else "postgresql"
    return HealthResponse(
        status="ok",
        database=db_backend,
        timezone=settings.reporting_timezone,
    )
