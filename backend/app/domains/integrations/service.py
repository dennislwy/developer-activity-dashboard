"""Business logic for provider catalog and GitLab integration management."""

import logging
import uuid
from collections.abc import Callable

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import ConflictError, NotFoundError
from app.core.logging import redact_secrets
from app.core.security import CredentialCipher
from app.db.base import utc_now
from app.domains.commits.exclusion_service import FileExclusionService
from app.domains.integrations.gitlab.client import GitLabClient
from app.domains.integrations.gitlab.schemas import GitLabProjectData
from app.domains.integrations.models import IntegrationConnection
from app.domains.integrations.repository import IntegrationRepository
from app.domains.integrations.schemas import (
    GitLabConnectionCreateRequest,
    GitLabConnectionListResponse,
    GitLabConnectionResponse,
    GitLabConnectionTestResponse,
    GitLabConnectionUpdateRequest,
    GitLabDiscoveredGroup,
    GitLabDiscoveredGroupListResponse,
    GitLabDiscoveredProject,
    GitLabDiscoveredProjectListResponse,
    GitLabMetadataSyncResponse,
    GitLabTrackGroupRequest,
    GitLabTrackGroupResponse,
    ProviderCardResponse,
    ProviderListResponse,
)
from app.domains.projects.models import Project
from app.domains.projects.repository import ProjectRepository

logger = logging.getLogger(__name__)

_PROJECT_COLOR_PALETTE: tuple[str, ...] = (
    "#603fe1",
    "#159b89",
    "#2f6fed",
    "#d97706",
    "#dc2626",
    "#0f766e",
    "#7c3aed",
    "#db2777",
    "#0284c7",
    "#65a30d",
)

GitLabClientFactory = Callable[[IntegrationConnection, str, Settings], GitLabClient]


def default_gitlab_client_factory(
    connection: IntegrationConnection,
    access_token: str,
    settings: Settings,
    transport: httpx.AsyncBaseTransport | None = None,
) -> GitLabClient:
    """Create a GitLabClient configured from application settings."""
    return GitLabClient(
        base_url=connection.base_url,
        access_token=access_token,
        timeout_seconds=settings.gitlab_request_timeout_seconds,
        max_retries=settings.gitlab_max_retries,
        max_concurrency=settings.gitlab_max_concurrency_per_host,
        min_request_interval_seconds=settings.gitlab_min_request_interval_seconds,
        transport=transport,
    )


def _to_connection_response(connection: IntegrationConnection) -> GitLabConnectionResponse:
    """Serialize an IntegrationConnection without exposing stored credentials."""
    return GitLabConnectionResponse(
        id=connection.id,
        provider=connection.provider,
        name=connection.name,
        base_url=connection.base_url,
        status=connection.status,
        is_active=connection.is_active,
        last_verified_at=connection.last_verified_at,
        last_error=connection.last_error,
        has_credential=bool(connection.encrypted_credential),
        created_at=connection.created_at,
        updated_at=connection.updated_at,
    )


class IntegrationService:
    """Manages integration providers, encrypted GitLab credentials, and project discovery."""

    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        client_factory: GitLabClientFactory | None = None,
    ) -> None:
        self._session = session
        self._settings = settings
        self._repo = IntegrationRepository(session)
        self._cipher = CredentialCipher(settings)
        self._client_factory = client_factory or default_gitlab_client_factory

    async def list_providers(self) -> ProviderListResponse:
        """Return supported provider cards with configured and connected counts."""
        gitlab_connections = await self._repo.list_by_provider("gitlab")
        configured = len(gitlab_connections)
        connected = sum(
            1 for conn in gitlab_connections if conn.is_active and conn.status == "connected"
        )
        if configured == 0:
            status_label = "unconfigured"
        elif connected > 0:
            status_label = "connected"
        else:
            status_label = "configured"

        return ProviderListResponse(
            items=[
                ProviderCardResponse(
                    provider="gitlab",
                    name="GitLab",
                    category="Developer Tools",
                    description=(
                        "Connect GitLab repositories to collect commits and developer activity."
                    ),
                    configured_count=configured,
                    connected_count=connected,
                    status=status_label,
                )
            ]
        )

    async def list_gitlab_connections(self) -> GitLabConnectionListResponse:
        """List all configured GitLab connections excluding credentials."""
        connections = await self._repo.list_by_provider("gitlab")
        return GitLabConnectionListResponse(
            items=[_to_connection_response(conn) for conn in connections]
        )

    async def create_gitlab_connection(
        self, payload: GitLabConnectionCreateRequest
    ) -> GitLabConnectionResponse:
        """Create a new GitLab connection with an encrypted write-only access token."""
        existing = await self._repo.get_by_provider_and_url("gitlab", payload.base_url)
        if existing is not None:
            raise ConflictError(
                f"A GitLab connection for '{payload.base_url}' already exists",
                code="duplicate_connection",
            )

        encrypted = self._cipher.encrypt(payload.access_token.strip())
        connection = await self._repo.create(
            provider="gitlab",
            name=payload.name,
            base_url=payload.base_url,
            encrypted_credential=encrypted,
            is_active=payload.is_active,
        )
        await self._session.commit()
        await self._session.refresh(connection)
        return _to_connection_response(connection)

    async def update_gitlab_connection(
        self,
        connection_id: uuid.UUID,
        payload: GitLabConnectionUpdateRequest,
    ) -> GitLabConnectionResponse:
        """Update connection metadata and replace token only when non-blank."""
        connection = await self._get_gitlab_connection(connection_id)

        if payload.base_url is not None and payload.base_url != connection.base_url:
            conflict = await self._repo.get_by_provider_and_url("gitlab", payload.base_url)
            if conflict is not None and conflict.id != connection.id:
                raise ConflictError(
                    f"A GitLab connection for '{payload.base_url}' already exists",
                    code="duplicate_connection",
                )
            connection.base_url = payload.base_url

        if payload.name is not None:
            connection.name = payload.name.strip()
        if payload.is_active is not None:
            connection.is_active = payload.is_active

        # Blank or omitted access_token preserves existing stored credentials.
        if payload.access_token is not None and payload.access_token.strip():
            connection.encrypted_credential = self._cipher.encrypt(payload.access_token.strip())
            connection.status = "pending"
            connection.last_error = None

        await self._session.commit()
        await self._session.refresh(connection)
        return _to_connection_response(connection)

    async def delete_gitlab_connection(self, connection_id: uuid.UUID) -> None:
        """Delete a GitLab connection when no tracked projects still reference it."""
        connection = await self._get_gitlab_connection(connection_id)
        linked_projects = await self._repo.count_linked_projects(connection.id)
        if linked_projects > 0:
            raise ConflictError(
                f"Cannot delete GitLab connection while {linked_projects} project(s) "
                "still reference it; delete those projects first",
                code="connection_in_use",
            )
        await self._repo.delete(connection)
        await self._session.commit()

    async def test_gitlab_connection(
        self, connection_id: uuid.UUID
    ) -> GitLabConnectionTestResponse:
        """Test connectivity and read access for a configured GitLab connection."""
        connection = await self._get_gitlab_connection(connection_id)
        client = self.build_client_for_connection(connection)
        checked_at = utc_now()
        outcome = await client.test_connection()

        if outcome.ok:
            connection.status = "connected"
            connection.last_verified_at = checked_at
            connection.last_error = None
        else:
            connection.status = "error"
            connection.last_error = redact_secrets(outcome.error or "Connection test failed")

        await self._session.commit()
        return GitLabConnectionTestResponse(
            connection_id=connection.id,
            ok=outcome.ok,
            status=connection.status,
            gitlab_version=outcome.gitlab_version,
            checked_at=checked_at,
            error=connection.last_error,
        )

    async def discover_gitlab_projects(
        self,
        connection_id: uuid.UUID,
        *,
        search: str | None = None,
    ) -> GitLabDiscoveredProjectListResponse:
        """List accessible repositories from GitLab and mark already-tracked entries."""
        connection = await self._get_gitlab_connection(connection_id)
        client = self.build_client_for_connection(connection)
        remote_projects = await client.list_projects(search=search)

        tracked_stmt = select(Project.gitlab_project_id).where(
            Project.connection_id == connection.id
        )
        tracked_ids = {int(row[0]) for row in (await self._session.execute(tracked_stmt)).all()}

        return GitLabDiscoveredProjectListResponse(
            items=[
                GitLabDiscoveredProject(
                    gitlab_project_id=item.gitlab_project_id,
                    gitlab_group_id=item.gitlab_group_id,
                    name=item.name,
                    repository_path=item.repository_path,
                    description=item.description,
                    web_url=item.web_url,
                    default_branch=item.default_branch,
                    archived=item.archived,
                    marked_for_deletion=item.marked_for_deletion,
                    already_tracked=item.gitlab_project_id in tracked_ids,
                )
                for item in remote_projects
            ]
        )

    async def discover_gitlab_groups(
        self,
        connection_id: uuid.UUID,
        *,
        search: str | None = None,
    ) -> GitLabDiscoveredGroupListResponse:
        """Discover accessible GitLab groups, cache them locally, and count tracked repos."""
        connection = await self._get_gitlab_connection(connection_id)
        client = self.build_client_for_connection(connection)
        remote_groups = await client.list_groups(search=search)

        proj_repo = ProjectRepository(self._session)
        if remote_groups:
            await proj_repo.upsert_groups(connection.id, remote_groups)
            await self._session.commit()

        tracked_projects = await proj_repo.list_projects_by_connection(connection.id)
        tracked_paths = [p.repository_path.lower() for p in tracked_projects]

        items: list[GitLabDiscoveredGroup] = []
        for group in remote_groups:
            prefix = f"{group.full_path.lower()}/"
            tracked_count = sum(1 for path in tracked_paths if path.startswith(prefix))
            items.append(
                GitLabDiscoveredGroup(
                    gitlab_group_id=group.gitlab_group_id,
                    parent_gitlab_group_id=group.parent_gitlab_group_id,
                    name=group.name,
                    path=group.path,
                    full_path=group.full_path,
                    description=group.description,
                    web_url=group.web_url,
                    tracked_project_count=tracked_count,
                )
            )

        return GitLabDiscoveredGroupListResponse(items=items)

    async def track_gitlab_group(
        self,
        connection_id: uuid.UUID,
        gitlab_group_id: int,
        payload: GitLabTrackGroupRequest,
    ) -> GitLabTrackGroupResponse:
        """Bulk-track eligible repositories under a GitLab group and its optional subgroups."""
        connection = await self._get_gitlab_connection(connection_id)
        client = self.build_client_for_connection(connection)
        remote_projects = await client.list_group_projects(
            gitlab_group_id,
            include_subgroups=payload.include_subgroups,
        )

        proj_repo = ProjectRepository(self._session)
        existing_projects = await proj_repo.list_projects_by_connection(connection.id)
        existing_by_gl_id = {p.gitlab_project_id: p for p in existing_projects}

        created_ids: list[uuid.UUID] = []
        already_tracked = 0
        skipped = 0
        color_offset = len(existing_projects)

        for remote in remote_projects:
            if remote.gitlab_project_id in existing_by_gl_id:
                already_tracked += 1
                continue
            if payload.exclude_archived and remote.archived:
                skipped += 1
                continue
            if payload.exclude_marked_for_deletion and remote.marked_for_deletion:
                skipped += 1
                continue

            color = _PROJECT_COLOR_PALETTE[color_offset % len(_PROJECT_COLOR_PALETTE)]
            color_offset += 1
            created = await proj_repo.create(
                connection_id=connection.id,
                gitlab_project_id=remote.gitlab_project_id,
                gitlab_group_id=remote.gitlab_group_id,
                name=remote.name,
                repository_path=remote.repository_path,
                description=remote.description,
                web_url=remote.web_url,
                default_branch=remote.default_branch,
                color=color,
                is_active=True,
                archived=remote.archived,
                marked_for_deletion=remote.marked_for_deletion,
            )
            existing_by_gl_id[remote.gitlab_project_id] = created
            created_ids.append(created.id)

        await self._session.commit()
        return GitLabTrackGroupResponse(
            gitlab_group_id=gitlab_group_id,
            tracked_count=len(created_ids),
            already_tracked_count=already_tracked,
            skipped_count=skipped,
            created_project_ids=created_ids,
        )

    async def sync_connection_metadata(
        self,
        connection_id: uuid.UUID,
    ) -> GitLabMetadataSyncResponse:
        """Refresh GitLab groups and tracked project paths/group links for a connection."""
        connection = await self._get_gitlab_connection(connection_id)
        client = self.build_client_for_connection(connection)
        proj_repo = ProjectRepository(self._session)

        remote_groups = await client.list_groups()
        tracked_projects = await proj_repo.list_projects_by_connection(connection.id)

        # Complete all GitLab HTTP lookups before opening a SQLite write transaction so
        # concurrent API requests (such as tracking groups) are never blocked on network I/O.
        resolved_remotes: dict[uuid.UUID, GitLabProjectData] = {}
        if tracked_projects:
            remote_projects = await client.list_projects(max_pages=50)
            remote_by_id: dict[int, GitLabProjectData] = {
                item.gitlab_project_id: item for item in remote_projects
            }
            for project in tracked_projects:
                remote = remote_by_id.get(project.gitlab_project_id)
                if remote is None:
                    remote = await client.get_project(project.gitlab_project_id)
                if remote is not None:
                    resolved_remotes[project.id] = remote

        groups_synced = await proj_repo.upsert_groups(connection.id, remote_groups)
        updated_count = 0
        moved_count = 0
        moved_project_ids: list[uuid.UUID] = []
        for project in tracked_projects:
            remote = resolved_remotes.get(project.id)
            if remote is None:
                continue

            changed, moved = self.apply_remote_project_metadata(project, remote)
            if changed:
                updated_count += 1
            if moved:
                moved_count += 1
                moved_project_ids.append(project.id)

        if moved_project_ids:
            await self._session.flush()
            exclusion_service = FileExclusionService(self._session)
            await exclusion_service.recalculate_commits(
                project_ids=moved_project_ids,
                commit_transaction=False,
            )

        await self._session.commit()
        return GitLabMetadataSyncResponse(
            connection_id=connection.id,
            groups_synced=groups_synced,
            projects_updated=updated_count,
            projects_moved=moved_count,
        )

    @staticmethod
    def apply_remote_project_metadata(
        project: Project,
        remote: GitLabProjectData,
    ) -> tuple[bool, bool]:
        """Apply GitLab-owned metadata onto a Project without overwriting admin overrides.

        Preserves admin-edited `name`, `color`, `description`, and `is_active`.
        Returns `(changed, moved)` where `moved` is True when path or group changed.
        """
        moved = False
        changed = False

        new_path = remote.repository_path.strip()
        if new_path and new_path != project.repository_path:
            logger.info(
                "GitLab project %d moved/renamed: %s -> %s",
                project.gitlab_project_id,
                project.repository_path,
                new_path,
            )
            project.repository_path = new_path
            moved = True
            changed = True

        if remote.gitlab_group_id != project.gitlab_group_id:
            if project.gitlab_group_id is not None:
                moved = True
            project.gitlab_group_id = remote.gitlab_group_id
            changed = True

        new_url = remote.web_url.strip()
        if new_url and new_url != project.web_url:
            project.web_url = new_url
            changed = True

        new_branch = remote.default_branch.strip()
        if new_branch and new_branch != project.default_branch:
            project.default_branch = new_branch
            changed = True

        if remote.archived != project.archived:
            project.archived = remote.archived
            changed = True

        if remote.marked_for_deletion != project.marked_for_deletion:
            project.marked_for_deletion = remote.marked_for_deletion
            changed = True

        return changed, moved

    def build_client_for_connection(self, connection: IntegrationConnection) -> GitLabClient:
        """Decrypt the stored token and construct a GitLabClient for the connection."""
        token = self._cipher.decrypt(connection.encrypted_credential)
        return self._client_factory(connection, token, self._settings)

    async def _get_gitlab_connection(self, connection_id: uuid.UUID) -> IntegrationConnection:
        """Fetch a GitLab connection or raise NotFoundError."""
        connection = await self._repo.get_by_id(connection_id)
        if connection is None or connection.provider != "gitlab":
            raise NotFoundError(f"GitLab connection {connection_id} not found")
        return connection
