"""Database repository for integration connections."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.models import Project


class IntegrationRepository:
    """Async repository for IntegrationConnection persistence."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_by_provider(self, provider: str) -> list[IntegrationConnection]:
        """Return all connections for a provider ordered by name."""
        stmt = (
            select(IntegrationConnection)
            .where(IntegrationConnection.provider == provider)
            .order_by(IntegrationConnection.name.asc())
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def get_by_id(self, connection_id: uuid.UUID) -> IntegrationConnection | None:
        """Fetch a connection by primary key."""
        result = await self._session.execute(
            select(IntegrationConnection).where(IntegrationConnection.id == connection_id)
        )
        return result.scalar_one_or_none()

    async def get_by_provider_and_url(
        self, provider: str, base_url: str
    ) -> IntegrationConnection | None:
        """Fetch a connection by its unique (provider, base_url) key."""
        stmt = select(IntegrationConnection).where(
            IntegrationConnection.provider == provider,
            IntegrationConnection.base_url == base_url,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def create(
        self,
        *,
        provider: str,
        name: str,
        base_url: str,
        encrypted_credential: str,
        is_active: bool,
    ) -> IntegrationConnection:
        """Insert a new integration connection record."""
        connection = IntegrationConnection(
            provider=provider,
            name=name.strip(),
            base_url=base_url,
            encrypted_credential=encrypted_credential,
            status="pending",
            is_active=is_active,
        )
        self._session.add(connection)
        await self._session.flush()
        return connection

    async def count_linked_projects(self, connection_id: uuid.UUID) -> int:
        """Return the number of tracked projects referencing this connection."""
        stmt = select(func.count(Project.id)).where(Project.connection_id == connection_id)
        return int((await self._session.execute(stmt)).scalar_one())

    async def delete(self, connection: IntegrationConnection) -> None:
        """Delete an integration connection record."""
        await self._session.delete(connection)
        await self._session.flush()
