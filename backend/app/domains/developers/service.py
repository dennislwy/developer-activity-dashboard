"""Business logic for developer catalog and identity alias management."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.domains.developers.models import Developer
from app.domains.developers.repository import DeveloperRepository, normalize_email
from app.domains.developers.schemas import (
    DeveloperCreateRequest,
    DeveloperIdentityCreateRequest,
    DeveloperIdentityResponse,
    DeveloperListResponse,
    DeveloperResponse,
    DeveloperUpdateRequest,
    UnmappedAuthorItem,
    UnmappedAuthorListResponse,
)


def derive_initials(display_name: str) -> str:
    """Compute one- or two-character avatar initials from a display name."""
    parts = [part for part in display_name.strip().split() if part]
    if not parts:
        return "?"
    if len(parts) == 1:
        return parts[0][0].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def to_developer_response(developer: Developer) -> DeveloperResponse:
    """Serialize a Developer ORM entity into its API schema."""
    return DeveloperResponse(
        id=developer.id,
        display_name=developer.display_name,
        initials=derive_initials(developer.display_name),
        role=developer.role,
        color=developer.color,
        avatar_color=developer.avatar_color,
        is_active=developer.is_active,
        identities=[
            DeveloperIdentityResponse.model_validate(identity)
            for identity in sorted(developer.identities, key=lambda i: i.email_normalized)
        ],
    )


class DeveloperService:
    """Service managing developers, email aliases, and commit attribution updates."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = DeveloperRepository(session)

    async def list_developers(self, *, include_inactive: bool = False) -> DeveloperListResponse:
        """Return all active (or all) developers."""
        developers = await self._repo.list_developers(include_inactive=include_inactive)
        return DeveloperListResponse(items=[to_developer_response(dev) for dev in developers])

    async def create_developer(self, payload: DeveloperCreateRequest) -> DeveloperResponse:
        """Create a developer, attach optional email aliases, and backfill commit attribution."""
        normalized_emails = list(
            dict.fromkeys(normalize_email(e) for e in payload.emails if e.strip())
        )
        for email in normalized_emails:
            if "@" not in email:
                raise ValidationAppError(f"Invalid email address: {email}")
            existing = await self._repo.get_identity_by_email(email)
            if existing is not None:
                raise ConflictError(
                    f"Email alias '{email}' is already assigned to another developer"
                )

        developer = await self._repo.create_developer(
            display_name=payload.display_name,
            role=payload.role,
            color=payload.color,
            avatar_color=payload.avatar_color,
            is_active=payload.is_active,
        )
        for email in normalized_emails:
            await self._repo.add_identity(developer_id=developer.id, email_normalized=email)
            await self._repo.assign_commits_for_email(
                email_normalized=email,
                developer_id=developer.id,
            )

        await self._session.commit()
        refreshed = await self._repo.get_by_id(developer.id)
        assert refreshed is not None
        return to_developer_response(refreshed)

    async def update_developer(
        self, developer_id: uuid.UUID, payload: DeveloperUpdateRequest
    ) -> DeveloperResponse:
        """Update mutable developer profile fields."""
        developer = await self._repo.get_by_id(developer_id)
        if developer is None:
            raise NotFoundError(f"Developer {developer_id} not found")

        if payload.display_name is not None:
            developer.display_name = payload.display_name.strip()
        if payload.role is not None:
            developer.role = payload.role.strip()
        if payload.color is not None:
            developer.color = payload.color
        if payload.avatar_color is not None:
            developer.avatar_color = payload.avatar_color
        if payload.is_active is not None:
            developer.is_active = payload.is_active

        await self._session.commit()
        refreshed = await self._repo.get_by_id(developer_id)
        assert refreshed is not None
        return to_developer_response(refreshed)

    async def delete_developer(self, developer_id: uuid.UUID, *, force: bool = False) -> None:
        """Delete a developer, guarding against accidental loss of commit attribution."""
        developer = await self._repo.get_by_id(developer_id)
        if developer is None:
            raise NotFoundError(f"Developer {developer_id} not found")

        linked_commits = await self._repo.count_commits(developer_id)
        if linked_commits > 0 and not force:
            raise ConflictError(
                f"Developer has {linked_commits} linked commit(s); "
                "pass force=true to unlink commits and delete",
                code="developer_has_commits",
            )

        if linked_commits > 0:
            await self._repo.unlink_commits(developer_id)
        await self._repo.delete_developer(developer)
        await self._session.commit()

    async def add_identity(
        self,
        developer_id: uuid.UUID,
        payload: DeveloperIdentityCreateRequest,
    ) -> DeveloperIdentityResponse:
        """Add an email alias to a developer and recompute attribution on existing commits."""
        developer = await self._repo.get_by_id(developer_id)
        if developer is None:
            raise NotFoundError(f"Developer {developer_id} not found")

        email_normalized = normalize_email(payload.email)
        if "@" not in email_normalized:
            raise ValidationAppError(f"Invalid email address: {payload.email}")

        existing = await self._repo.get_identity_by_email(email_normalized)
        if existing is not None:
            raise ConflictError(f"Email alias '{email_normalized}' is already assigned")

        identity = await self._repo.add_identity(
            developer_id=developer_id,
            email_normalized=email_normalized,
            gitlab_user_id=payload.gitlab_user_id,
        )
        await self._repo.assign_commits_for_email(
            email_normalized=email_normalized,
            developer_id=developer_id,
        )
        await self._session.commit()
        await self._session.refresh(identity)
        return DeveloperIdentityResponse.model_validate(identity)

    async def delete_identity(self, developer_id: uuid.UUID, identity_id: uuid.UUID) -> None:
        """Remove an email alias and clear attribution on commits matching that email."""
        identity = await self._repo.get_identity_by_id(identity_id)
        if identity is None or identity.developer_id != developer_id:
            raise NotFoundError(f"Identity {identity_id} not found for developer {developer_id}")

        email_normalized = identity.email_normalized
        await self._repo.delete_identity(identity)
        await self._repo.assign_commits_for_email(
            email_normalized=email_normalized,
            developer_id=None,
        )
        await self._session.commit()

    async def list_unmapped_authors(self) -> UnmappedAuthorListResponse:
        """Return observed commit authors not yet mapped to any internal developer."""
        rows = await self._repo.list_unmapped_authors()
        return UnmappedAuthorListResponse(
            items=[
                UnmappedAuthorItem(
                    author_email=email,
                    author_name=name,
                    commit_count=count,
                    last_committed_at=last_at,
                )
                for email, name, count, last_at in rows
            ]
        )
