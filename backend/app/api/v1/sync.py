"""Repository sync health and manual sync trigger endpoints."""

import uuid

from fastapi import APIRouter, Request, status

from app.api.deps import AppSettings, CurrentAdmin, CurrentUser, DbSession, GitLabFactoryDep
from app.domains.logs.service import SystemLogService, extract_client_ip, format_actor_label
from app.domains.sync.schemas import (
    SyncRunBatchResponse,
    SyncRunCreateRequest,
    SyncRunResponse,
    SyncStatusResponse,
)
from app.domains.sync.service import SyncService

router = APIRouter(prefix="/sync", tags=["sync"])


@router.get("/status", response_model=SyncStatusResponse)
async def get_sync_status(
    session: DbSession,
    settings: AppSettings,
    _user: CurrentUser,
    client_factory: GitLabFactoryDep,
) -> SyncStatusResponse:
    """Return repository sync health and last successful completion timestamps."""
    service = SyncService(session, settings, client_factory=client_factory)
    return await service.get_status()


@router.post("/runs", response_model=SyncRunBatchResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_sync_runs(
    request: Request,
    payload: SyncRunCreateRequest,
    session: DbSession,
    settings: AppSettings,
    admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> SyncRunBatchResponse:
    """Queue a manual or backfill sync for selected or all active projects."""
    service = SyncService(session, settings, client_factory=client_factory)
    result = await service.enqueue_runs(payload)
    await SystemLogService(session, settings).record(
        level="INFO",
        category="sync",
        event="sync.triggered",
        message=f"Queued {len(result.runs)} {payload.trigger} sync run(s)",
        actor_user_id=admin.id,
        actor_label=format_actor_label(admin),
        request_method="POST",
        request_path="/api/v1/sync/runs",
        status_code=status.HTTP_202_ACCEPTED,
        ip_address=extract_client_ip(request),
        details={"trigger": payload.trigger, "runs_queued": len(result.runs)},
        commit=True,
    )
    return result


@router.get("/runs/{run_id}", response_model=SyncRunResponse)
async def get_sync_run(
    run_id: uuid.UUID,
    session: DbSession,
    settings: AppSettings,
    _user: CurrentUser,
    client_factory: GitLabFactoryDep,
) -> SyncRunResponse:
    """Poll the status and counters of a requested sync run."""
    service = SyncService(session, settings, client_factory=client_factory)
    return await service.get_run(run_id)
