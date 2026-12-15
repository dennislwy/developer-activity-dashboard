"""Database repository for tracked projects and synced GitLab groups."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import dialect_upsert, utc_now
from app.domains.integrations.gitlab.schemas import GitLabGroupData
from app.domains.projects.models import GitLabGroup, Project
from app.domains.sync.models import ProjectSyncState


class ProjectRepository:
    """Async repository for Project and GitLabGroup persistence."""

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

    async def list_projects_by_connection(self, connection_id: uuid.UUID) -> list[Project]:
        """Return all tracked projects (active and paused) for a given connection."""
        stmt = select(Project).where(Project.connection_id == connection_id)
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def list_groups(self, *, connection_id: uuid.UUID | None = None) -> list[GitLabGroup]:
        """Return synced GitLab groups ordered by full_path."""
        stmt = select(GitLabGroup)
        if connection_id is not None:
            stmt = stmt.where(GitLabGroup.connection_id == connection_id)
        stmt = stmt.order_by(GitLabGroup.full_path.asc())
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def upsert_groups(
        self,
        connection_id: uuid.UUID,
        groups: list[GitLabGroupData],
    ) -> int:
        """Insert or update GitLab groups keyed by (connection_id, gitlab_group_id)."""
        if not groups:
            return 0
        now = utc_now()
        dialect_name = self._session.get_bind().dialect.name
        for item in groups:
            stmt = (
                dialect_upsert(dialect_name, GitLabGroup)
                .values(
                    id=uuid.uuid4(),
                    connection_id=connection_id,
                    gitlab_group_id=item.gitlab_group_id,
                    parent_gitlab_group_id=item.parent_gitlab_group_id,
                    name=item.name.strip(),
                    path=item.path.strip(),
                    full_path=item.full_path.strip(),
                    description=item.description.strip() if item.description else None,
                    web_url=item.web_url.strip(),
                    created_at=now,
                    updated_at=now,
                )
                .on_conflict_do_update(
                    index_elements=["connection_id", "gitlab_group_id"],
                    set_={
                        "parent_gitlab_group_id": item.parent_gitlab_group_id,
                        "name": item.name.strip(),
                        "path": item.path.strip(),
                        "full_path": item.full_path.strip(),
                        "description": item.description.strip() if item.description else None,
                        "web_url": item.web_url.strip(),
                        "updated_at": now,
                    },
                )
            )
            await self._session.execute(stmt)
        await self._session.flush()
        return len(groups)

    async def get_by_id(self, project_id: uuid.UUID) -> Project | None:
        """Fetch a project by primary key."""
        result = await self._session.execute(select(Project).where(Project.id == project_id))
        return result.scalar_one_or_none()

    async def get_group_by_id(self, group_id: uuid.UUID) -> GitLabGroup | None:
        """Fetch a synced GitLab group by primary key."""
        result = await self._session.execute(select(GitLabGroup).where(GitLabGroup.id == group_id))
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
        gitlab_group_id: int | None = None,
        archived: bool = False,
        marked_for_deletion: bool = False,
    ) -> Project:
        """Persist a new Project and initialize its ProjectSyncState row."""
        project = Project(
            connection_id=connection_id,
            gitlab_project_id=gitlab_project_id,
            gitlab_group_id=gitlab_group_id,
            name=name.strip(),
            repository_path=repository_path.strip(),
            description=description.strip() if description else None,
            web_url=web_url.strip(),
            default_branch=default_branch.strip(),
            color=color,
            is_active=is_active,
            archived=archived,
            marked_for_deletion=marked_for_deletion,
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
