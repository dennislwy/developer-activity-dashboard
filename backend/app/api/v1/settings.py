"""Application reporting settings endpoints (file exclusion rules and recalculation)."""

from fastapi import APIRouter

from app.api.deps import CurrentAdmin, CurrentUser, DbSession
from app.domains.commits.exclusion_service import FileExclusionService
from app.domains.commits.schemas import (
    FileExclusionRecalculateRequest,
    FileExclusionRecalculateResponse,
    FileExclusionSettingsResponse,
    FileExclusionSettingsUpdateRequest,
    FileExclusionSettingsUpdateResponse,
)

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("/file-exclusions", response_model=FileExclusionSettingsResponse)
async def get_file_exclusion_settings(
    session: DbSession,
    _user: CurrentUser,
) -> FileExclusionSettingsResponse:
    """Return global file-exclusion glob patterns and commit file-indexing coverage."""
    service = FileExclusionService(session)
    return await service.get_settings()


@router.put("/file-exclusions", response_model=FileExclusionSettingsUpdateResponse)
async def update_file_exclusion_settings(
    payload: FileExclusionSettingsUpdateRequest,
    session: DbSession,
    _admin: CurrentAdmin,
) -> FileExclusionSettingsUpdateResponse:
    """Update global file-exclusion rules and optionally recalculate indexed commits."""
    service = FileExclusionService(session)
    return await service.update_settings(payload)


@router.post("/file-exclusions/recalculate", response_model=FileExclusionRecalculateResponse)
async def recalculate_file_exclusions(
    session: DbSession,
    _admin: CurrentAdmin,
    payload: FileExclusionRecalculateRequest | None = None,
) -> FileExclusionRecalculateResponse:
    """Recalculate commit effective line counts locally from stored commit_files rows."""
    service = FileExclusionService(session)
    project_id = payload.project_id if payload is not None else None
    return await service.recalculate_response(project_id=project_id)
