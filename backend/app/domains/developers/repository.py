"""Database repository for developers, identity aliases, and commit attribution."""

import uuid
from datetime import datetime
from typing import Any, cast

from sqlalchemy import func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domains.commits.models import Commit
from app.domains.developers.models import Developer, DeveloperIdentity


def normalize_email(email: str) -> str:
    """Trim and case-fold an author email address for consistent identity lookup."""
    return email.strip().casefold()


class DeveloperRepository:
    """Async repository for Developer and DeveloperIdentity persistence."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_developers(self, *, include_inactive: bool = False) -> list[Developer]:
        """Return developers ordered alphabetically by display name."""
        stmt = select(Developer).options(selectinload(Developer.identities))
        if not include_inactive:
            stmt = stmt.where(Developer.is_active.is_(True))
        stmt = stmt.order_by(Developer.display_name.asc())
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def get_by_id(self, developer_id: uuid.UUID) -> Developer | None:
        """Fetch a single developer with eagerly loaded identities."""
        stmt = (
            select(Developer)
            .options(selectinload(Developer.identities))
            .where(Developer.id == developer_id)
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_avatar(
        self, developer_id: uuid.UUID
    ) -> tuple[bytes | None, str | None, datetime | None] | None:
        """Fetch stored avatar binary, content type, and timestamp for a developer."""
        stmt = select(
            Developer.avatar_data,
            Developer.avatar_content_type,
            Developer.avatar_updated_at,
        ).where(Developer.id == developer_id)
        result = await self._session.execute(stmt)
        row = result.one_or_none()
        if row is None:
            return None
        return (row[0], row[1], row[2])

    async def get_identity_by_email(self, email_normalized: str) -> DeveloperIdentity | None:
        """Look up a developer identity by normalized email."""
        stmt = select(DeveloperIdentity).where(
            DeveloperIdentity.email_normalized == email_normalized
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_identity_by_id(self, identity_id: uuid.UUID) -> DeveloperIdentity | None:
        """Fetch an identity record by primary key."""
        stmt = select(DeveloperIdentity).where(DeveloperIdentity.id == identity_id)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_email_map(self) -> dict[str, uuid.UUID]:
        """Return a mapping of normalized email address to internal developer UUID."""
        stmt = select(DeveloperIdentity.email_normalized, DeveloperIdentity.developer_id)
        result = await self._session.execute(stmt)
        return {row[0]: row[1] for row in result.all()}

    async def create_developer(
        self,
        *,
        display_name: str,
        role: str,
        color: str,
        avatar_color: str | None,
        is_active: bool,
    ) -> Developer:
        """Persist a new Developer record."""
        developer = Developer(
            display_name=display_name.strip(),
            role=role.strip(),
            color=color,
            avatar_color=avatar_color,
            is_active=is_active,
        )
        self._session.add(developer)
        await self._session.flush()
        return developer

    async def add_identity(
        self,
        *,
        developer_id: uuid.UUID,
        email_normalized: str,
        gitlab_user_id: int | None = None,
    ) -> DeveloperIdentity:
        """Attach a normalized email alias to a developer."""
        identity = DeveloperIdentity(
            developer_id=developer_id,
            email_normalized=email_normalized,
            gitlab_user_id=gitlab_user_id,
        )
        self._session.add(identity)
        await self._session.flush()
        return identity

    async def delete_identity(self, identity: DeveloperIdentity) -> None:
        """Delete an identity alias."""
        await self._session.delete(identity)
        await self._session.flush()

    async def count_commits(self, developer_id: uuid.UUID) -> int:
        """Return the number of commits currently attributed to a developer."""
        stmt = select(func.count(Commit.id)).where(Commit.developer_id == developer_id)
        return int((await self._session.execute(stmt)).scalar_one())

    async def unlink_commits(self, developer_id: uuid.UUID) -> int:
        """Clear developer attribution on all commits linked to a developer."""
        stmt = update(Commit).where(Commit.developer_id == developer_id).values(developer_id=None)
        result = cast(CursorResult[Any], await self._session.execute(stmt))
        return int(result.rowcount or 0)

    async def delete_developer(self, developer: Developer) -> None:
        """Delete a developer record (identities cascade automatically)."""
        await self._session.delete(developer)
        await self._session.flush()

    async def assign_commits_for_email(
        self,
        *,
        email_normalized: str,
        developer_id: uuid.UUID | None,
    ) -> int:
        """Recompute developer attribution for stored commits matching an email.

        Args:
            email_normalized: Trimmed lowercase author email.
            developer_id: Target developer UUID, or None to unmap.

        Returns:
            Number of commit rows updated.
        """
        stmt = (
            update(Commit)
            .where(func.lower(func.trim(Commit.author_email)) == email_normalized)
            .values(developer_id=developer_id)
        )
        result = cast(CursorResult[Any], await self._session.execute(stmt))
        return int(result.rowcount or 0)

    async def list_unmapped_authors(self) -> list[tuple[str, str, int, datetime]]:
        """List distinct author emails with unmapped commits ordered by commit count."""
        normalized_email = func.lower(func.trim(Commit.author_email))
        stmt = (
            select(
                normalized_email.label("author_email"),
                func.max(Commit.author_name).label("author_name"),
                func.count(Commit.id).label("commit_count"),
                func.max(Commit.committed_at).label("last_committed_at"),
            )
            .where(Commit.developer_id.is_(None))
            .group_by(normalized_email)
            .order_by(func.count(Commit.id).desc())
        )
        result = await self._session.execute(stmt)
        return [(str(row[0]), str(row[1]), int(row[2]), row[3]) for row in result.all()]
