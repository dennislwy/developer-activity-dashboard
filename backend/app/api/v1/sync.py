"""Repository sync health and manual sync trigger endpoints."""

import uuid

from fastapi import APIRouter, status

from app.api.deps import AppSettings, CurrentAdmin, CurrentUser, DbSession, GitLabFactoryDep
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
    payload: SyncRunCreateRequest,
    session: DbSession,
    settings: AppSettings,
    _admin: CurrentAdmin,
    client_factory: GitLabFactoryDep,
) -> SyncRunBatchResponse:
    """Queue a manual or backfill sync for selected or all active projects."""
    service = SyncService(session, settings, client_factory=client_factory)
    return await service.enqueue_runs(payload)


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
