"""Business logic for tracked dashboard projects."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.domains.commits.exclusion_service import (
    FileExclusionService,
    validate_exclusion_patterns,
)
from app.domains.commits.file_exclusions import serialize_patterns_json
from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.repository import ProjectRepository
from app.domains.projects.schemas import (
    ProjectCreateRequest,
    ProjectGroupListResponse,
    ProjectGroupResponse,
    ProjectGroupUpdateRequest,
    ProjectGroupUpdateResponse,
    ProjectListResponse,
    ProjectResponse,
    ProjectUpdateRequest,
)


class ProjectService:
    """Service managing tracked GitLab repositories."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = ProjectRepository(session)

    async def list_projects(self, *, include_inactive: bool = False) -> ProjectListResponse:
        """Return all active (or all) tracked projects."""
        projects = await self._repo.list_projects(include_inactive=include_inactive)
        return ProjectListResponse(
            items=[ProjectResponse.model_validate(project) for project in projects]
        )

    async def list_groups(self) -> ProjectGroupListResponse:
        """Return all synced GitLab groups ordered by full_path."""
        groups = await self._repo.list_groups()
        return ProjectGroupListResponse(
            items=[ProjectGroupResponse.model_validate(group) for group in groups]
        )

    async def update_group(
        self,
        group_id: uuid.UUID,
        payload: ProjectGroupUpdateRequest,
    ) -> ProjectGroupUpdateResponse:
        """Update per-group file exclusion rules and recalculate descendant projects locally."""
        group = await self._repo.get_group_by_id(group_id)
        if group is None:
            raise NotFoundError(f"Project group {group_id} not found")

        exclusions_changed = False
        if payload.file_exclusion_mode is not None:
            if group.file_exclusion_mode != payload.file_exclusion_mode:
                exclusions_changed = True
            group.file_exclusion_mode = payload.file_exclusion_mode
        if payload.file_exclusion_patterns is not None:
            cleaned_patterns = validate_exclusion_patterns(payload.file_exclusion_patterns)
            serialized = serialize_patterns_json(cleaned_patterns)
            if group.file_exclusion_patterns_json != serialized:
                exclusions_changed = True
            group.file_exclusion_patterns_json = serialized
        if "exclude_gitlab_generated_override" in payload.model_fields_set:
            if group.exclude_gitlab_generated_override != payload.exclude_gitlab_generated_override:
                exclusions_changed = True
            group.exclude_gitlab_generated_override = payload.exclude_gitlab_generated_override

        await self._session.flush()
        exclusion_service = FileExclusionService(self._session)
        affected_project_ids = await exclusion_service.find_descendant_project_ids(group)

        recalculated_commits = 0
        updated_commits = 0
        if exclusions_changed and affected_project_ids:
            recalculated_commits, updated_commits = await exclusion_service.recalculate_commits(
                project_ids=affected_project_ids,
                commit_transaction=False,
            )

        await self._session.commit()
        await self._session.refresh(group)
        base = ProjectGroupResponse.model_validate(group)
        return ProjectGroupUpdateResponse(
            **base.model_dump(),
            affected_projects=len(affected_project_ids),
            recalculated_commits=recalculated_commits,
            updated_commits=updated_commits,
        )

    async def create_project(self, payload: ProjectCreateRequest) -> ProjectResponse:
        """Register a GitLab repository under an existing integration connection."""
        conn_result = await self._session.execute(
            select(IntegrationConnection).where(IntegrationConnection.id == payload.connection_id)
        )
        if conn_result.scalar_one_or_none() is None:
            raise NotFoundError(f"Integration connection {payload.connection_id} not found")

        existing = await self._repo.get_by_connection_and_gitlab_id(
            payload.connection_id, payload.gitlab_project_id
        )
        if existing is not None:
            raise ConflictError(
                f"GitLab project {payload.gitlab_project_id} is already configured "
                "for this connection"
            )

        project = await self._repo.create(
            connection_id=payload.connection_id,
            gitlab_project_id=payload.gitlab_project_id,
            gitlab_group_id=payload.gitlab_group_id,
            name=payload.name,
            repository_path=payload.repository_path,
            description=payload.description,
            web_url=payload.web_url,
            default_branch=payload.default_branch,
            color=payload.color,
            is_active=payload.is_active,
            archived=payload.archived,
            marked_for_deletion=payload.marked_for_deletion,
        )
        await self._session.commit()
        await self._session.refresh(project)
        return ProjectResponse.model_validate(project)

    async def update_project(
        self, project_id: uuid.UUID, payload: ProjectUpdateRequest
    ) -> ProjectResponse:
        """Update tracked project metadata or active flag."""
        project = await self._repo.get_by_id(project_id)
        if project is None:
            raise NotFoundError(f"Project {project_id} not found")

        if payload.name is not None:
            project.name = payload.name.strip()
        if payload.description is not None:
            project.description = payload.description.strip() or None
        if payload.default_branch is not None:
            project.default_branch = payload.default_branch.strip()
        if payload.color is not None:
            project.color = payload.color
        if payload.is_active is not None:
            project.is_active = payload.is_active

        exclusions_changed = False
        if payload.file_exclusion_mode is not None:
            if project.file_exclusion_mode != payload.file_exclusion_mode:
                exclusions_changed = True
            project.file_exclusion_mode = payload.file_exclusion_mode
            if payload.file_exclusion_mode == "inherit" and payload.file_exclusion_patterns is None:
                # Keep patterns cleared only if explicitly provided; inherit ignores them anyway.
                pass
        if payload.file_exclusion_patterns is not None:
            cleaned_patterns = validate_exclusion_patterns(payload.file_exclusion_patterns)
            serialized = serialize_patterns_json(cleaned_patterns)
            if project.file_exclusion_patterns_json != serialized:
                exclusions_changed = True
            project.file_exclusion_patterns_json = serialized
        if "exclude_gitlab_generated_override" in payload.model_fields_set:
            if (
                project.exclude_gitlab_generated_override
                != payload.exclude_gitlab_generated_override
            ):
                exclusions_changed = True
            project.exclude_gitlab_generated_override = payload.exclude_gitlab_generated_override

        await self._session.flush()
        if exclusions_changed:
            exclusion_service = FileExclusionService(self._session)
            await exclusion_service.recalculate_commits(
                project_id=project.id,
                commit_transaction=False,
            )

        await self._session.commit()
        await self._session.refresh(project)
        return ProjectResponse.model_validate(project)

    async def delete_project(self, project_id: uuid.UUID) -> None:
        """Delete a tracked project and its associated commits and sync history."""
        project = await self._repo.get_by_id(project_id)
        if project is None:
            raise NotFoundError(f"Project {project_id} not found")
        await self._repo.delete(project)
        await self._session.commit()
