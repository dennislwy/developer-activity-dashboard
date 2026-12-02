"""Database repository for tracked projects."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.projects.models import Project
from app.domains.sync.models import ProjectSyncState


class ProjectRepository:
    """Async repository for Project persistence."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_projects(self, *, include_inactive: bool = False) -> list[Project]:
        """Return tracked projects ordered alphabetically by name."""
        stmt = select(Project)
        if not include_inactive:
            stmt = stmt.where(Project.is_active.is_(True))
        stmt = stmt.order_by(Project.name.asc())
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def get_by_id(self, project_id: uuid.UUID) -> Project | None:
        """Fetch a project by primary key."""
        result = await self._session.execute(select(Project).where(Project.id == project_id))
        return result.scalar_one_or_none()

    async def get_by_connection_and_gitlab_id(
        self,
        connection_id: uuid.UUID,
        gitlab_project_id: int,
    ) -> Project | None:
        """Fetch a project by its unique (connection_id, gitlab_project_id) pair."""
        stmt = select(Project).where(
            Project.connection_id == connection_id,
            Project.gitlab_project_id == gitlab_project_id,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def create(
        self,
        *,
        connection_id: uuid.UUID,
        gitlab_project_id: int,
        name: str,
        repository_path: str,
        description: str | None,
        web_url: str,
        default_branch: str,
        color: str,
        is_active: bool,
    ) -> Project:
        """Persist a new Project and initialize its ProjectSyncState row."""
        project = Project(
            connection_id=connection_id,
            gitlab_project_id=gitlab_project_id,
            name=name.strip(),
            repository_path=repository_path.strip(),
            description=description.strip() if description else None,
            web_url=web_url.strip(),
            default_branch=default_branch.strip(),
            color=color,
            is_active=is_active,
        )
        self._session.add(project)
        await self._session.flush()
        self._session.add(ProjectSyncState(project_id=project.id))
        await self._session.flush()
        return project

    async def delete(self, project: Project) -> None:
        """Delete a tracked project and cascade-delete its commits and sync records."""
        await self._session.delete(project)
        await self._session.flush()
