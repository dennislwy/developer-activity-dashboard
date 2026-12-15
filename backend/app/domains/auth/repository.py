"""Database repository for dashboard user accounts."""

import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User


class UserRepository:
    """Async repository encapsulating User queries."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: uuid.UUID) -> User | None:
        """Fetch a user by primary key."""
        result = await self._session.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()

    async def get_by_email_or_username(self, identifier: str) -> User | None:
        """Look up a user case-insensitively by email address or username."""
        normalized = identifier.strip().casefold()
        stmt = select(User).where(
            or_(
                func.lower(User.email) == normalized,
                func.lower(User.username) == normalized,
            )
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_email(self, email: str) -> User | None:
        """Look up a user case-insensitively by email address."""
        normalized = email.strip().casefold()
        stmt = select(User).where(func.lower(User.email) == normalized)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_username(self, username: str) -> User | None:
        """Look up a user case-insensitively by username."""
        normalized = username.strip().casefold()
        stmt = select(User).where(func.lower(User.username) == normalized)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_users(self, *, include_inactive: bool = True) -> list[User]:
        """List dashboard user accounts ordered by creation timestamp and username."""
        stmt = select(User)
        if not include_inactive:
            stmt = stmt.where(User.is_active.is_(True))
        stmt = stmt.order_by(User.created_at.asc(), User.username.asc())
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def count_active_admins(self, *, exclude_user_id: uuid.UUID | None = None) -> int:
        """Count active administrator accounts, optionally excluding one user."""
        stmt = (
            select(func.count())
            .select_from(User)
            .where(User.role == "admin", User.is_active.is_(True))
        )
        if exclude_user_id is not None:
            stmt = stmt.where(User.id != exclude_user_id)
        result = await self._session.execute(stmt)
        return int(result.scalar_one())

    async def delete(self, user: User) -> None:
        """Delete a user record and flush the active transaction."""
        await self._session.delete(user)
        await self._session.flush()

    async def create(
        self,
        *,
        email: str,
        username: str,
        display_name: str,
        role: str,
        password_hash: str,
        is_active: bool = True,
    ) -> User:
        """Insert a new user record and flush it to the active transaction."""
        user = User(
            email=email.strip().casefold(),
            username=username.strip().casefold(),
            display_name=display_name.strip(),
            role=role,
            password_hash=password_hash,
            is_active=is_active,
        )
        self._session.add(user)
        await self._session.flush()
        return user
