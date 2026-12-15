"""Business logic for developer catalog and identity alias management."""

import base64
import binascii
import hashlib
import re
import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.core.security import CredentialCipher
from app.db.base import utc_now
from app.domains.commits.models import Commit
from app.domains.developers.models import Developer
from app.domains.developers.repository import DeveloperRepository, normalize_email
from app.domains.developers.schemas import (
    DeveloperAvatarUploadRequest,
    DeveloperCreateRequest,
    DeveloperIdentityCreateRequest,
    DeveloperIdentityResponse,
    DeveloperListResponse,
    DeveloperResponse,
    DeveloperUpdateRequest,
    UnmappedAuthorItem,
    UnmappedAuthorListResponse,
)
from app.domains.integrations.repository import IntegrationRepository
from app.domains.integrations.service import GitLabClientFactory, default_gitlab_client_factory
from app.domains.projects.models import Project

MAX_AVATAR_BYTES = 200 * 1024
_DATA_URI_RE = re.compile(
    r"^data:(?P<mime>image/(?:png|jpeg|jpg|webp|gif));base64,(?P<b64>[A-Za-z0-9+/=\s]+)$",
    re.IGNORECASE,
)


def _detect_image_mime(raw: bytes) -> str | None:
    """Sniff supported raster image format from magic bytes."""
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    if raw.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    return None


def parse_and_validate_avatar(image_data: str) -> tuple[bytes, str]:
    """Decode and validate a base64 image data URI against format and 200 KB size rules.

    Args:
        image_data: Base64-encoded data URI (`data:image/<type>;base64,...`).

    Returns:
        Tuple of `(raw_bytes, canonical_mime_type)`.

    Raises:
        ValidationAppError: If format, magic bytes, base64 encoding, or 200 KB size limit fails.
    """
    match = _DATA_URI_RE.match(image_data.strip())
    if match is None:
        raise ValidationAppError(
            "Unsupported avatar image format. Use PNG, JPEG, WebP, or GIF.",
            code="invalid_avatar_type",
        )

    declared_mime = match.group("mime").lower()
    if declared_mime == "image/jpg":
        declared_mime = "image/jpeg"

    try:
        raw = base64.b64decode(match.group("b64"), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValidationAppError(
            "Avatar image payload is not valid base64.",
            code="invalid_avatar_data",
        ) from exc

    if len(raw) == 0:
        raise ValidationAppError("Avatar image cannot be empty.", code="invalid_avatar_data")

    if len(raw) > MAX_AVATAR_BYTES:
        raise ValidationAppError(
            "Avatar image exceeds the maximum file size of 200 KB.",
            code="avatar_too_large",
        )

    detected_mime = _detect_image_mime(raw)
    if detected_mime is None or detected_mime != declared_mime:
        raise ValidationAppError(
            "Avatar image content does not match a supported PNG, JPEG, WebP, or GIF image.",
            code="invalid_avatar_type",
        )

    return raw, detected_mime


def derive_initials(display_name: str) -> str:
    """Compute one- or two-character avatar initials from a display name."""
    parts = [part for part in display_name.strip().split() if part]
    if not parts:
        return "?"
    if len(parts) == 1:
        return parts[0][0].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def to_developer_response(
    developer: Developer, *, api_v1_prefix: str = "/api/v1"
) -> DeveloperResponse:
    """Serialize a Developer ORM entity into its API schema."""
    avatar_url: str | None = None
    if developer.avatar_content_type and developer.avatar_updated_at is not None:
        version = int(developer.avatar_updated_at.timestamp() * 1000)
        avatar_url = f"{api_v1_prefix}/developers/{developer.id}/avatar?v={version}"

    return DeveloperResponse(
        id=developer.id,
        display_name=developer.display_name,
        initials=derive_initials(developer.display_name),
        role=developer.role,
        color=developer.color,
        avatar_color=developer.avatar_color,
        avatar_url=avatar_url,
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

    async def get_avatar(self, developer_id: uuid.UUID) -> tuple[bytes, str, str]:
        """Return stored avatar image bytes, MIME type, and strong ETag for a developer."""
        row = await self._repo.get_avatar(developer_id)
        if row is None:
            raise NotFoundError(f"Developer {developer_id} not found")
        data, content_type, _updated_at = row
        if not data or not content_type:
            raise NotFoundError(f"Developer {developer_id} does not have a custom avatar")
        etag = f'"{hashlib.sha256(data).hexdigest()[:16]}"'
        return data, content_type, etag

    async def upload_avatar(
        self,
        developer_id: uuid.UUID,
        payload: DeveloperAvatarUploadRequest,
    ) -> DeveloperResponse:
        """Validate and persist a developer avatar image (max 200 KB)."""
        developer = await self._repo.get_by_id(developer_id)
        if developer is None:
            raise NotFoundError(f"Developer {developer_id} not found")

        raw_bytes, mime_type = parse_and_validate_avatar(payload.image_data)
        developer.avatar_data = raw_bytes
        developer.avatar_content_type = mime_type
        developer.avatar_updated_at = utc_now()
        await self._session.commit()

        refreshed = await self._repo.get_by_id(developer_id)
        assert refreshed is not None
        return to_developer_response(refreshed)

    async def remove_avatar(self, developer_id: uuid.UUID) -> DeveloperResponse:
        """Clear a developer's custom avatar image so the UI falls back to initials."""
        developer = await self._repo.get_by_id(developer_id)
        if developer is None:
            raise NotFoundError(f"Developer {developer_id} not found")

        developer.avatar_data = None
        developer.avatar_content_type = None
        developer.avatar_updated_at = None
        await self._session.commit()

        refreshed = await self._repo.get_by_id(developer_id)
        assert refreshed is not None
        return to_developer_response(refreshed)

    async def import_gitlab_avatar(
        self,
        developer_id: uuid.UUID,
        *,
        settings: Settings,
        client_factory: GitLabClientFactory | None = None,
    ) -> DeveloperResponse:
        """Fetch a developer's avatar from an active GitLab connection and store it locally."""
        developer = await self._repo.get_by_id(developer_id)
        if developer is None:
            raise NotFoundError(f"Developer {developer_id} not found")

        emails = [identity.email_normalized for identity in developer.identities]
        gitlab_user_ids = [
            identity.gitlab_user_id
            for identity in developer.identities
            if identity.gitlab_user_id is not None
        ]
        if not emails and not gitlab_user_ids:
            raise ValidationAppError(
                "Add at least one Git email alias to import this developer's GitLab avatar.",
                code="no_developer_identities",
            )

        integration_repo = IntegrationRepository(self._session)
        connections = [
            conn for conn in await integration_repo.list_by_provider("gitlab") if conn.is_active
        ]
        if not connections:
            raise ValidationAppError(
                "No active GitLab integration is configured.",
                code="no_gitlab_connection",
            )

        cipher = CredentialCipher(settings)
        factory = client_factory or default_gitlab_client_factory

        commit_match_conditions = [Commit.developer_id == developer.id]
        if emails:
            commit_match_conditions.append(func.lower(Commit.author_email).in_(emails))

        author_names_result = await self._session.execute(
            select(Commit.author_name).where(or_(*commit_match_conditions)).distinct().limit(10)
        )
        candidate_names: list[str] = [developer.display_name]
        for author_name in author_names_result.scalars().all():
            cleaned = author_name.strip()
            if cleaned and cleaned not in candidate_names:
                candidate_names.append(cleaned)

        for connection in connections:
            project_ids_result = await self._session.execute(
                select(Project.gitlab_project_id)
                .join(Commit, Commit.project_id == Project.id)
                .where(
                    Project.connection_id == connection.id,
                    or_(*commit_match_conditions),
                )
                .group_by(Project.gitlab_project_id)
                .order_by(func.count(Commit.id).desc())
                .limit(5)
            )
            conn_project_ids = [int(pid) for pid in project_ids_result.scalars().all()]

            token = cipher.decrypt(connection.encrypted_credential)
            client = factory(connection, token, settings)
            avatar_url, resolved_user_id = await client.resolve_user_avatar(
                emails=emails,
                gitlab_user_ids=gitlab_user_ids,
                candidate_names=candidate_names,
                gitlab_project_ids=conn_project_ids,
                size=192,
            )
            if not avatar_url:
                continue

            raw_bytes = await client.download_avatar_bytes(avatar_url, max_bytes=MAX_AVATAR_BYTES)
            mime_type = _detect_image_mime(raw_bytes)
            if mime_type is None:
                raise ValidationAppError(
                    "GitLab returned an unsupported avatar image format.",
                    code="invalid_avatar_type",
                )

            if resolved_user_id is not None:
                for identity in developer.identities:
                    if identity.gitlab_user_id is None:
                        identity.gitlab_user_id = resolved_user_id

            developer.avatar_data = raw_bytes
            developer.avatar_content_type = mime_type
            developer.avatar_updated_at = utc_now()
            await self._session.commit()

            refreshed = await self._repo.get_by_id(developer_id)
            assert refreshed is not None
            return to_developer_response(refreshed)

        raise NotFoundError(
            "Could not find a GitLab avatar for this developer's mapped identities.",
            code="gitlab_avatar_not_found",
        )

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
