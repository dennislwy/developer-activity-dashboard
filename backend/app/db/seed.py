"""Idempotent seed script for the admin user and optional demo data.

Usage:
    python -m app.db.seed               # admin user + demo data (local development)
    python -m app.db.seed --admin-only  # admin user only (production)
"""

import argparse
import asyncio
import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

import app.db.models  # noqa: F401
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.core.security import CredentialCipher, hash_password
from app.db.session import create_engine_from_url, create_session_factory
from app.domains.auth.repository import UserRepository
from app.domains.commits.models import Commit, CommitBranch
from app.domains.developers.models import Developer
from app.domains.developers.repository import DeveloperRepository
from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.models import Project
from app.domains.sync.models import ProjectSyncState

logger = logging.getLogger(__name__)

DEMO_DEVELOPERS: tuple[dict[str, Any], ...] = (
    {
        "display_name": "Dennis",
        "role": "Software Developer",
        "color": "#603fe1",
        "avatar_color": "#e4ddff",
        "emails": ["dennis@acme.com"],
    },
    {
        "display_name": "Ali",
        "role": "Software Developer",
        "color": "#159b89",
        "avatar_color": "#d4f1e8",
        "emails": ["ali@acme.com"],
    },
    {
        "display_name": "CK",
        "role": "Software Developer",
        "color": "#a46cce",
        "avatar_color": "#f0dcfa",
        "emails": ["ck@acme.com"],
    },
    {
        "display_name": "Kelvin Lai",
        "role": "Software Developer",
        "color": "#397bc7",
        "avatar_color": "#dceaff",
        "emails": ["kelvin.lai@acme.com"],
    },
)

DEMO_PROJECTS: tuple[dict[str, Any], ...] = (
    {
        "gitlab_project_id": 1001,
        "name": "Face Recognition",
        "repository_path": "acme/fr-processing-worker",
        "description": "Distributed recognition processing and camera worker services",
        "web_url": "https://gitlab.com/acme/fr-processing-worker",
        "default_branch": "main",
        "color": "#603fe1",
    },
    {
        "gitlab_project_id": 1002,
        "name": "Attendance",
        "repository_path": "acme/attendance",
        "description": "Attendance events, reporting and staff management",
        "web_url": "https://gitlab.com/acme/attendance",
        "default_branch": "main",
        "color": "#159b89",
    },
    {
        "gitlab_project_id": 1003,
        "name": "Licensing",
        "repository_path": "acme/licensing-service",
        "description": "Subscription activation and feature entitlement service",
        "web_url": "https://gitlab.com/acme/licensing-service",
        "default_branch": "main",
        "color": "#d28a24",
    },
    {
        "gitlab_project_id": 1004,
        "name": "Auth Service",
        "repository_path": "acme/auth-service",
        "description": "Authentication, token issuance and access control",
        "web_url": "https://gitlab.com/acme/auth-service",
        "default_branch": "main",
        "color": "#397bc7",
    },
)

_DEMO_MESSAGES: tuple[tuple[str, ...], ...] = (
    (
        "Add camera stream health reporting",
        "Implement face embedding sync",
        "Refactor recognition worker pipeline",
        "Add camera assignment endpoint",
        "Improve inference queue handling",
    ),
    (
        "Add attendance analysis filters",
        "Update check-in event validation",
        "Implement attendance report export",
        "Refactor schedule aggregation",
        "Improve event list pagination",
    ),
    (
        "Add license activation endpoint",
        "Implement expiry fallback logic",
        "Update entitlement cache",
        "Validate signed license payload",
        "Refactor organization license queries",
    ),
    (
        "Implement refresh token rotation",
        "Add API key scope validation",
        "Refactor user session service",
        "Update access token claims",
        "Improve JWKS cache handling",
    ),
)

_DEMO_BRANCHES: tuple[str, ...] = (
    "main",
    "develop",
    "feature/activity-api",
    "feature/reporting",
)

_DEMO_WEIGHTS: tuple[tuple[float, ...], ...] = (
    (1.8, 1.1, 0.6, 1.2),
    (0.5, 1.5, 0.8, 1.1),
    (0.9, 0.4, 1.3, 0.6),
    (0.5, 0.6, 0.7, 1.5),
)


async def ensure_admin_user(session: AsyncSession, settings: Settings) -> None:
    """Create the initial administrator user if it does not already exist.

    Args:
        session: Active async SQLAlchemy session. The caller commits.
        settings: Application settings with the seed admin credentials.

    Raises:
        ValueError: The admin user does not exist and SEED_ADMIN_PASSWORD is empty.
    """
    repo = UserRepository(session)
    existing = await repo.get_by_email_or_username(settings.seed_admin_email)
    if existing is not None:
        return
    if not settings.seed_admin_password:
        # Login rejects an empty password, so such an admin could never sign in.
        raise ValueError("SEED_ADMIN_PASSWORD must be set to create the admin user")
    await repo.create(
        email=settings.seed_admin_email,
        username=settings.seed_admin_username,
        display_name=settings.seed_admin_display_name,
        role="admin",
        password_hash=hash_password(settings.seed_admin_password),
        is_active=True,
    )


async def seed_demo_data(session: AsyncSession, settings: Settings) -> None:
    """Populate idempotent demo data matching the approved HTML prototype.

    Args:
        session: Active async SQLAlchemy session.
        settings: Application settings for encryption key and reporting timezone.
    """
    await ensure_admin_user(session, settings)

    dev_repo = DeveloperRepository(session)
    existing_devs = await dev_repo.list_developers(include_inactive=True)
    dev_by_name: dict[str, Developer] = {dev.display_name: dev for dev in existing_devs}
    ordered_devs: list[Developer] = []

    for spec in DEMO_DEVELOPERS:
        dev = dev_by_name.get(spec["display_name"])
        if dev is None:
            dev = await dev_repo.create_developer(
                display_name=spec["display_name"],
                role=spec["role"],
                color=spec["color"],
                avatar_color=spec["avatar_color"],
                is_active=True,
            )
            for email in spec["emails"]:
                await dev_repo.add_identity(developer_id=dev.id, email_normalized=email)
        ordered_devs.append(dev)

    conn_stmt = select(IntegrationConnection).where(
        IntegrationConnection.provider == "gitlab",
        IntegrationConnection.base_url == "https://gitlab.com",
    )
    connection = (await session.execute(conn_stmt)).scalar_one_or_none()
    if connection is None:
        cipher = CredentialCipher(settings)
        connection = IntegrationConnection(
            provider="gitlab",
            name="GitLab (Demo)",
            base_url="https://gitlab.com",
            encrypted_credential=cipher.encrypt("demo-placeholder-token"),
            status="connected",
            is_active=True,
            last_verified_at=datetime.now(UTC),
        )
        session.add(connection)
        await session.flush()

    ordered_projects: list[Project] = []
    for p_spec in DEMO_PROJECTS:
        proj_stmt = select(Project).where(
            Project.connection_id == connection.id,
            Project.gitlab_project_id == p_spec["gitlab_project_id"],
        )
        project = (await session.execute(proj_stmt)).scalar_one_or_none()
        if project is None:
            project = Project(
                connection_id=connection.id,
                gitlab_project_id=p_spec["gitlab_project_id"],
                name=p_spec["name"],
                repository_path=p_spec["repository_path"],
                description=p_spec["description"],
                web_url=p_spec["web_url"],
                default_branch=p_spec["default_branch"],
                color=p_spec["color"],
                is_active=True,
            )
            session.add(project)
            await session.flush()
            session.add(
                ProjectSyncState(
                    project_id=project.id,
                    last_success_at=datetime.now(UTC),
                    watermark_at=datetime.now(UTC),
                )
            )
        ordered_projects.append(project)

    # Seed commits only when the commits table is empty to keep seeding idempotent.
    commit_count = (await session.execute(select(func.count(Commit.id)))).scalar_one()
    if commit_count == 0:
        tz = settings.timezone
        today_local = datetime.now(tz).date()
        start_day = today_local - timedelta(days=31)
        now_utc = datetime.now(UTC)

        for offset in range(32):
            local_date = start_day + timedelta(days=offset)
            if local_date.weekday() >= 5:
                continue
            for p_idx, project in enumerate(ordered_projects):
                for d_idx, dev in enumerate(ordered_devs):
                    if (offset * 3 + p_idx * 5 + d_idx * 2) % 11 == 0:
                        continue
                    seed_val = (offset + 1) * (p_idx + 3) * (d_idx + 5)
                    hour = 9 + (seed_val % 9)
                    minute = (seed_val * 13) % 60
                    local_dt = datetime(
                        local_date.year,
                        local_date.month,
                        local_date.day,
                        hour,
                        minute,
                        tzinfo=tz,
                    )
                    utc_dt = local_dt.astimezone(UTC)
                    weight = _DEMO_WEIGHTS[p_idx][d_idx]
                    added = round((40 + (seed_val % 123)) * weight)
                    removed = round((10 + (seed_val % 49)) * weight)
                    title = _DEMO_MESSAGES[p_idx][(offset + d_idx) % len(_DEMO_MESSAGES[p_idx])]
                    branch = _DEMO_BRANCHES[(offset + p_idx + d_idx) % len(_DEMO_BRANCHES)]
                    sha_num = ((offset * 16 + p_idx * 4 + d_idx + 1) * 92821) & 0xFFFFFFFF
                    sha = f"{sha_num:08x}".ljust(40, "0")
                    email = DEMO_DEVELOPERS[d_idx]["emails"][0]

                    commit = Commit(
                        project_id=project.id,
                        sha=sha,
                        author_name=dev.display_name,
                        author_email=email,
                        developer_id=dev.id,
                        authored_at=utc_dt,
                        committed_at=utc_dt,
                        report_date=local_date,
                        title=title,
                        message=f"{title}\n\nSeeded demonstration commit.",
                        parent_count=1,
                        additions=added,
                        deletions=removed,
                        stats_complete=True,
                        web_url=f"{project.web_url}/-/commit/{sha}",
                    )
                    session.add(commit)
                    await session.flush()
                    session.add(
                        CommitBranch(
                            commit_id=commit.id,
                            branch_name=branch,
                            observed_at=now_utc,
                        )
                    )

    await session.commit()


async def seed_admin_only(session: AsyncSession, settings: Settings) -> None:
    """Create the initial administrator user without any demo data.

    Args:
        session: Active async SQLAlchemy session.
        settings: Application settings with the seed admin credentials.
    """
    await ensure_admin_user(session, settings)
    await session.commit()


async def main(*, admin_only: bool = False) -> None:
    """Seed the configured database.

    Args:
        admin_only: Create only the admin user and skip the demo data.
    """
    settings = get_settings()
    configure_logging(settings.log_level)
    engine = create_engine_from_url(settings.database_url, echo=settings.db_echo)
    session_factory = create_session_factory(engine)
    try:
        async with session_factory() as session:
            if admin_only:
                await seed_admin_only(session, settings)
            else:
                await seed_demo_data(session, settings)
        logger.info("Seed completed successfully (%s).", "admin only" if admin_only else "demo")
    finally:
        await engine.dispose()


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse the seed command-line options.

    Args:
        argv: Arguments to parse. Defaults to ``sys.argv[1:]``.

    Returns:
        Parsed options with the ``admin_only`` flag.
    """
    parser = argparse.ArgumentParser(description="Seed the admin user and optional demo data.")
    parser.add_argument(
        "--admin-only",
        action="store_true",
        help="Create only the admin user from SEED_ADMIN_* settings; skip demo data.",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    asyncio.run(main(admin_only=_parse_args().admin_only))
