"""Shared FastAPI dependencies for database sessions, auth, and report filters."""

from collections.abc import AsyncGenerator
from datetime import date
from typing import Annotated

from fastapi import Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import BearerDependency, ensure_admin, resolve_current_user
from app.core.config import Settings
from app.core.exceptions import ForbiddenError
from app.domains.analytics.filters import ReportFilterScope, build_report_filter_scope
from app.domains.auth.models import User
from app.domains.integrations.service import GitLabClientFactory


def get_app_settings(request: Request) -> Settings:
    """Return the Settings instance attached to the FastAPI app state."""
    settings: Settings = request.app.state.settings
    return settings


def get_gitlab_client_factory(request: Request) -> GitLabClientFactory | None:
    """Return an optional injected GitLab client factory from app state."""
    factory: GitLabClientFactory | None = getattr(request.app.state, "gitlab_client_factory", None)
    return factory


async def get_db_session(request: Request) -> AsyncGenerator[AsyncSession]:
    """Yield an async database session scoped to a single HTTP request."""
    session_factory = request.app.state.session_factory
    async with session_factory() as session:
        yield session


DbSession = Annotated[AsyncSession, Depends(get_db_session)]
AppSettings = Annotated[Settings, Depends(get_app_settings)]
GitLabFactoryDep = Annotated[GitLabClientFactory | None, Depends(get_gitlab_client_factory)]


async def get_authenticated_user(
    request: Request,
    session: DbSession,
    settings: AppSettings,
    credentials: BearerDependency,
) -> User:
    """Authenticate the caller via JWT bearer header or cookie without forced-reset guard."""
    return await resolve_current_user(
        request=request,
        session=session,
        settings=settings,
        credentials=credentials,
    )


AuthenticatedUser = Annotated[User, Depends(get_authenticated_user)]


async def get_current_user(
    user: AuthenticatedUser,
) -> User:
    """Require an active user who does not have a pending forced password change."""
    if user.must_change_password:
        raise ForbiddenError(
            "You must change your password before continuing.",
            code="password_change_required",
        )
    return user


async def get_current_admin(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Require an authenticated administrator."""
    return ensure_admin(user)


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentAdmin = Annotated[User, Depends(get_current_admin)]


def get_report_filter_scope(
    settings: AppSettings,
    from_date: Annotated[date | None, Query(alias="from")] = None,
    to_date: Annotated[date | None, Query(alias="to")] = None,
    developer_ids: Annotated[str | None, Query()] = None,
    project_ids: Annotated[str | None, Query()] = None,
    tz: Annotated[str | None, Query(max_length=100)] = None,
    max_commit_lines: Annotated[int | None, Query(ge=1, le=1_000_000)] = None,
) -> ReportFilterScope:
    """Parse shared reporting query parameters preserving omitted vs explicit empty lists."""
    return build_report_filter_scope(
        from_date=from_date,
        to_date=to_date,
        developer_ids_raw=developer_ids,
        project_ids_raw=project_ids,
        settings=settings,
        tz_raw=tz,
        max_commit_lines=max_commit_lines,
    )


ReportScopeDep = Annotated[ReportFilterScope, Depends(get_report_filter_scope)]
