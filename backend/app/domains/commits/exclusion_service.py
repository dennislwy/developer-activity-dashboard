"""Service for global/per-project file exclusion settings and local commit recalculation."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import NotFoundError, ValidationAppError
from app.db.base import dialect_upsert, utc_now
from app.domains.commits.file_exclusions import (
    DEFAULT_FILE_EXCLUSION_PATTERNS,
    FileExclusionMatcher,
    compute_effective_commit_stats,
    normalize_patterns,
    parse_patterns_json,
    resolve_effective_matcher,
    serialize_patterns_json,
)
from app.domains.commits.models import Commit, FileExclusionConfig
from app.domains.commits.schemas import (
    FileExclusionRecalculateResponse,
    FileExclusionSettingsResponse,
    FileExclusionSettingsUpdateRequest,
    FileExclusionSettingsUpdateResponse,
)
from app.domains.projects.models import Project

_GLOBAL_CONFIG_ID = "global"
_MAX_PATTERN_COUNT = 300
_MAX_PATTERN_LENGTH = 260
_RECALC_CHUNK_SIZE = 200


def validate_exclusion_patterns(patterns: list[str]) -> list[str]:
    """Validate and normalize a list of user-supplied file exclusion glob patterns."""
    cleaned = normalize_patterns(patterns)
    if len(cleaned) > _MAX_PATTERN_COUNT:
        raise ValidationAppError(f"At most {_MAX_PATTERN_COUNT} exclusion patterns are allowed.")
    for pattern in cleaned:
        if len(pattern) > _MAX_PATTERN_LENGTH:
            raise ValidationAppError(
                f"Pattern exceeds maximum length of {_MAX_PATTERN_LENGTH} characters: "
                f"{pattern[:40]}..."
            )
    return cleaned


class FileExclusionService:
    """Manages global file exclusion rules and local commit metric recalculation."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_global_config(self) -> tuple[list[str], bool, datetime | None]:
        """Return (patterns, exclude_gitlab_generated, updated_at), falling back to defaults."""
        result = await self._session.execute(
            select(FileExclusionConfig).where(FileExclusionConfig.id == _GLOBAL_CONFIG_ID)
        )
        row = result.scalar_one_or_none()
        if row is None:
            return list(DEFAULT_FILE_EXCLUSION_PATTERNS), True, None
        return (
            parse_patterns_json(row.patterns_json),
            bool(row.exclude_gitlab_generated),
            row.updated_at,
        )

    async def build_matcher_for_project(self, project: Project) -> FileExclusionMatcher:
        """Build the effective FileExclusionMatcher combining global rules and project overrides."""
        global_patterns, global_exclude_generated, _ = await self.get_global_config()
        project_patterns = parse_patterns_json(project.file_exclusion_patterns_json)
        return resolve_effective_matcher(
            global_patterns=global_patterns,
            global_exclude_generated=global_exclude_generated,
            project_mode=project.file_exclusion_mode,
            project_patterns=project_patterns,
            project_exclude_generated_override=project.exclude_gitlab_generated_override,
        )

    async def _count_index_coverage(self) -> tuple[int, int]:
        """Return (indexed_commits, total_commits) across non-merge/all ingested commits."""
        total_stmt = select(func.count(Commit.id))
        indexed_stmt = select(func.count(Commit.id)).where(Commit.files_indexed.is_(True))
        total = int((await self._session.execute(total_stmt)).scalar_one() or 0)
        indexed = int((await self._session.execute(indexed_stmt)).scalar_one() or 0)
        return indexed, total

    async def get_settings(self) -> FileExclusionSettingsResponse:
        """Return current global file-exclusion rules and commit file-indexing coverage."""
        patterns, exclude_generated, updated_at = await self.get_global_config()
        indexed_commits, total_commits = await self._count_index_coverage()
        return FileExclusionSettingsResponse(
            patterns=patterns,
            default_patterns=list(DEFAULT_FILE_EXCLUSION_PATTERNS),
            exclude_gitlab_generated=exclude_generated,
            indexed_commits=indexed_commits,
            total_commits=total_commits,
            updated_at=updated_at,
        )

    async def update_settings(
        self,
        payload: FileExclusionSettingsUpdateRequest,
    ) -> FileExclusionSettingsUpdateResponse:
        """Save global file-exclusion settings and optionally recalculate indexed commits."""
        cleaned_patterns = validate_exclusion_patterns(payload.patterns)
        now = utc_now()
        bind = self._session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else "sqlite"

        upsert = (
            dialect_upsert(dialect_name, FileExclusionConfig.__table__)
            .values(
                id=_GLOBAL_CONFIG_ID,
                patterns_json=serialize_patterns_json(cleaned_patterns),
                exclude_gitlab_generated=payload.exclude_gitlab_generated,
                updated_at=now,
            )
            .on_conflict_do_update(
                index_elements=["id"],
                set_={
                    "patterns_json": serialize_patterns_json(cleaned_patterns),
                    "exclude_gitlab_generated": payload.exclude_gitlab_generated,
                    "updated_at": now,
                },
            )
        )
        await self._session.execute(upsert)
        await self._session.flush()

        recalculated_commits = 0
        updated_commits = 0
        if payload.recalculate:
            recalculated_commits, updated_commits = await self.recalculate_commits(
                project_id=None,
                commit_transaction=False,
            )

        await self._session.commit()
        indexed_commits, total_commits = await self._count_index_coverage()
        return FileExclusionSettingsUpdateResponse(
            patterns=cleaned_patterns,
            default_patterns=list(DEFAULT_FILE_EXCLUSION_PATTERNS),
            exclude_gitlab_generated=payload.exclude_gitlab_generated,
            indexed_commits=indexed_commits,
            total_commits=total_commits,
            updated_at=now,
            recalculated_commits=recalculated_commits,
            updated_commits=updated_commits,
        )

    async def recalculate_commits(
        self,
        *,
        project_id: uuid.UUID | None = None,
        commit_transaction: bool = True,
    ) -> tuple[int, int]:
        """Re-evaluate commit_files.is_excluded and commits.additions/deletions locally."""
        global_patterns, global_exclude_generated, _ = await self.get_global_config()

        proj_stmt = select(Project)
        if project_id is not None:
            proj_stmt = proj_stmt.where(Project.id == project_id)
        projects = list((await self._session.execute(proj_stmt)).scalars().all())
        if project_id is not None and not projects:
            raise NotFoundError(f"Project {project_id} not found")

        recalculated = 0
        updated = 0
        now = utc_now()

        for project in projects:
            project_patterns = parse_patterns_json(project.file_exclusion_patterns_json)
            matcher = resolve_effective_matcher(
                global_patterns=global_patterns,
                global_exclude_generated=global_exclude_generated,
                project_mode=project.file_exclusion_mode,
                project_patterns=project_patterns,
                project_exclude_generated_override=project.exclude_gitlab_generated_override,
            )

            id_stmt = (
                select(Commit.id)
                .where(
                    Commit.project_id == project.id,
                    Commit.files_indexed.is_(True),
                )
                .order_by(Commit.id.asc())
            )
            commit_ids = [row[0] for row in (await self._session.execute(id_stmt)).all()]

            for start in range(0, len(commit_ids), _RECALC_CHUNK_SIZE):
                chunk_ids = commit_ids[start : start + _RECALC_CHUNK_SIZE]
                chunk_stmt = (
                    select(Commit)
                    .options(selectinload(Commit.files))
                    .where(Commit.id.in_(chunk_ids))
                )
                commits = list((await self._session.execute(chunk_stmt)).scalars().all())
                for commit in commits:
                    eff_add, eff_del, excluded_flags = compute_effective_commit_stats(
                        commit.files,
                        raw_additions=commit.raw_additions,
                        raw_deletions=commit.raw_deletions,
                        matcher=matcher,
                    )
                    changed = False
                    for file_row, is_excl in zip(commit.files, excluded_flags, strict=True):
                        if file_row.is_excluded != is_excl:
                            file_row.is_excluded = is_excl
                            changed = True
                    if commit.additions != eff_add or commit.deletions != eff_del:
                        commit.additions = eff_add
                        commit.deletions = eff_del
                        commit.updated_at = now
                        changed = True
                    recalculated += 1
                    if changed:
                        updated += 1
                await self._session.flush()

        if commit_transaction:
            await self._session.commit()
        return recalculated, updated

    async def recalculate_response(
        self,
        *,
        project_id: uuid.UUID | None = None,
    ) -> FileExclusionRecalculateResponse:
        """Run local recalculation and wrap counters in a typed API response."""
        recalculated, updated = await self.recalculate_commits(
            project_id=project_id,
            commit_transaction=True,
        )
        return FileExclusionRecalculateResponse(
            recalculated_commits=recalculated,
            updated_commits=updated,
        )
