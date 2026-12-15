"""Tests for glob file exclusions, diff parsing, sync indexing, recalculation, and APIs."""

from datetime import UTC, date, datetime

import httpx
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.security import CredentialCipher
from app.domains.commits.file_exclusions import (
    DEFAULT_FILE_EXCLUSION_PATTERNS,
    FileExclusionMatcher,
    parse_unified_diff_counts,
)
from app.domains.commits.models import Commit, CommitFile
from app.domains.developers.schemas import DeveloperCreateRequest
from app.domains.developers.service import DeveloperService
from app.domains.integrations.gitlab.client import GitLabClient
from app.domains.integrations.models import IntegrationConnection
from app.domains.projects.models import GitLabGroup
from app.domains.projects.repository import ProjectRepository
from app.domains.sync.schemas import SyncRunCreateRequest
from app.domains.sync.service import SyncService


def test_glob_matcher_covers_migrations_openapi_html_and_lockfiles() -> None:
    """Verify default and custom glob patterns match root and nested generated files."""
    matcher = FileExclusionMatcher.build(
        [
            *DEFAULT_FILE_EXCLUSION_PATTERNS,
            "**/docs/show-me-html/*.html",
            "/root-only.json",
            "# comment line",
        ],
        exclude_gitlab_generated=True,
    )

    assert matcher.is_excluded("Migrations/20261210_Init.cs")
    assert matcher.is_excluded("src/Data/AppMigrations/20261210_AddUsers.cs")
    assert not matcher.is_excluded("src/Services/MigrationService.cs")
    assert matcher.is_excluded("alembic/versions/0001_initial_schema.py")
    assert matcher.is_excluded("backend/alembic/versions/0005_commit_files_and_ignore_rules.py")
    assert not matcher.is_excluded("backend/alembic/env.py")

    assert matcher.is_excluded("openapi.json")
    assert matcher.is_excluded("backend/openapi.json")
    assert matcher.is_excluded("openapi.yaml")
    assert matcher.is_excluded("docs/api/openapi.yml")
    assert matcher.is_excluded("swagger.yaml")
    assert matcher.is_excluded("backend/swagger.yml")
    assert matcher.is_excluded("docs/show-me-html/endpoints.html")
    assert matcher.is_excluded("backend/docs/show-me-html/how-backend-works.html")
    assert matcher.is_excluded("packages.lock.json")
    assert matcher.is_excluded("src/Api/packages.lock.json")
    assert matcher.is_excluded(".venv/bin/python")
    assert matcher.is_excluded("backend/.venv/lib/site-packages/pkg.py")
    assert not matcher.is_excluded("backend/.venv_notes/readme.md")
    assert matcher.is_excluded("__pycache__/main.cpython-314.pyc")
    assert matcher.is_excluded("backend/app/__pycache__/main.cpython-314.pyc")
    assert matcher.is_excluded("frontend/node_modules/react/index.js")
    assert matcher.is_excluded("src/Api/bin/Debug/net9.0/Api.dll")
    assert matcher.is_excluded("src/Api/obj/Debug/net9.0/Api.AssemblyInfo.cs")
    assert matcher.is_excluded("root-only.json")
    assert not matcher.is_excluded("nested/root-only.json")
    assert matcher.is_excluded("src/custom.ts", is_generated=True)
    assert not matcher.is_excluded("src/services/orders.cs")

    dir_matcher = FileExclusionMatcher.build(
        ["/root-build/", "docs/generated/"],
        exclude_gitlab_generated=False,
    )
    assert dir_matcher.is_excluded("root-build/app.js")
    assert not dir_matcher.is_excluded("nested/root-build/app.js")
    assert dir_matcher.is_excluded("docs/generated/api/index.html")
    assert not dir_matcher.is_excluded("other/docs/generated/api/index.html")

    bare_matcher = FileExclusionMatcher.build(["openapi.json"], exclude_gitlab_generated=False)
    assert bare_matcher.is_excluded("openapi.json")
    assert bare_matcher.is_excluded("api/v1/openapi.json")
    assert not bare_matcher.is_excluded("src/custom.ts", is_generated=True)


def test_parse_unified_diff_counts_ignores_headers_and_counts_hunk_lines() -> None:
    """Ensure hunk parsing ignores file headers while counting ++/-- content inside hunks."""
    diff_text = (
        "--- a/README.md\n"
        "+++ b/README.md\n"
        "@@ -1,4 +1,6 @@\n"
        " # Title\n"
        "----\n"
        "+---\n"
        "+++added plus line\n"
        "+normal addition\n"
        "\\ No newline at end of file\n"
    )
    additions, deletions = parse_unified_diff_counts(diff_text)
    assert additions == 3
    assert deletions == 1
    assert parse_unified_diff_counts("") == (0, 0)
    assert parse_unified_diff_counts(None) == (0, 0)


async def test_sync_file_exclusions_recalculate_and_project_override_flow(
    api_client: AsyncClient,
    seeded_users: dict[str, dict[str, str]],
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
) -> None:
    """Verify sync diff indexing, default exclusions, global/project edits, and detail payload."""
    admin_headers = seeded_users["admin"]
    viewer_headers = seeded_users["viewer"]
    client = api_client
    async with session_factory() as session:
        cipher = CredentialCipher(test_settings)
        conn = IntegrationConnection(
            provider="gitlab",
            name="ACME GitLab",
            base_url="https://gitlab.example.com",
            encrypted_credential=cipher.encrypt("glpat-diff-test"),
            status="connected",
            is_active=True,
        )
        session.add(conn)
        await session.flush()

        proj_repo = ProjectRepository(session)
        project = await proj_repo.create(
            connection_id=conn.id,
            gitlab_project_id=777,
            name="Billing Service",
            repository_path="acme/billing-service",
            description=None,
            web_url="https://gitlab.example.com/acme/billing-service",
            default_branch="main",
            color="#603fe1",
            is_active=True,
        )
        await session.commit()

        dev_service = DeveloperService(session)
        await dev_service.create_developer(
            DeveloperCreateRequest(
                display_name="Dennis",
                role="Engineer",
                color="#603fe1",
                emails=["dennis@acme.com"],
            )
        )
        project_id = project.id

    sha_mixed = "a" * 40
    sha_only_generated = "b" * 40
    sha_large_real = "c" * 40
    diff_calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/repository/branches"):
            return httpx.Response(200, json=[{"name": "main"}])
        if path.endswith("/repository/commits"):
            return httpx.Response(
                200,
                json=[
                    {
                        "id": sha_mixed,
                        "title": "Add billing endpoint and migration",
                        "message": "Add billing endpoint and migration",
                        "author_name": "Dennis",
                        "author_email": "dennis@acme.com",
                        "authored_date": "2026-12-01T09:00:00Z",
                        "committed_date": "2026-12-01T09:00:00Z",
                        "parent_ids": ["0" * 40],
                        "stats": {"additions": 5204, "deletions": 11},
                    },
                    {
                        "id": sha_only_generated,
                        "title": "Regenerate OpenAPI and HTML handbook",
                        "message": "Regenerate OpenAPI and HTML handbook",
                        "author_name": "Dennis",
                        "author_email": "dennis@acme.com",
                        "authored_date": "2026-12-01T10:00:00Z",
                        "committed_date": "2026-12-01T10:00:00Z",
                        "parent_ids": [sha_mixed],
                        "stats": {"additions": 400, "deletions": 20},
                    },
                    {
                        "id": sha_large_real,
                        "title": "Large handwritten module",
                        "message": "Large handwritten module",
                        "author_name": "Dennis",
                        "author_email": "dennis@acme.com",
                        "authored_date": "2026-12-01T11:00:00Z",
                        "committed_date": "2026-12-01T11:00:00Z",
                        "parent_ids": [sha_only_generated],
                        "stats": {"additions": 900, "deletions": 50},
                    },
                ],
            )
        if path.endswith(f"/repository/commits/{sha_mixed}/diff"):
            diff_calls.append(sha_mixed)
            return httpx.Response(
                200,
                json=[
                    {
                        "new_path": "src/Billing/InvoiceService.cs",
                        "old_path": "src/Billing/InvoiceService.cs",
                        "diff": "@@ -1,2 +1,4 @@\n line\n-old\n+new1\n+new2\n+new3\n",
                        "generated_file": False,
                        "too_large": False,
                    },
                    {
                        "new_path": "src/Billing/Migrations/20261201_AddInvoices.cs",
                        "old_path": "src/Billing/Migrations/20261201_AddInvoices.cs",
                        "diff": "@@ -0,0 +1,200 @@\n" + "+line\n" * 200,
                        "generated_file": False,
                        "too_large": False,
                    },
                    {
                        "new_path": "src/Billing/packages.lock.json",
                        "old_path": "src/Billing/packages.lock.json",
                        "diff": "",
                        "generated_file": False,
                        "too_large": True,
                    },
                    {
                        "new_path": "src/Billing/ClientProxy.cs",
                        "old_path": "src/Billing/ClientProxy.cs",
                        "diff": "@@ -1,10 +1,1 @@\n" + "-old\n" * 10 + "+new\n",
                        "generated_file": True,
                        "too_large": False,
                    },
                ],
            )
        if path.endswith(f"/repository/commits/{sha_only_generated}/diff"):
            diff_calls.append(sha_only_generated)
            return httpx.Response(
                200,
                json=[
                    {
                        "new_path": "backend/openapi.json",
                        "old_path": "backend/openapi.json",
                        "diff": "@@ -1,2 +1,4 @@\n-a\n-b\n+c\n+d\n+e\n+f\n",
                        "generated_file": False,
                        "too_large": False,
                    },
                    {
                        "new_path": "backend/__pycache__/app.cpython-314.pyc",
                        "old_path": "backend/__pycache__/app.cpython-314.pyc",
                        "diff": "@@ -0,0 +1,3 @@\n+<h1>\n+<h2>\n+<h3>\n",
                        "generated_file": False,
                        "too_large": False,
                    },
                ],
            )
        if path.endswith(f"/repository/commits/{sha_large_real}/diff"):
            diff_calls.append(sha_large_real)
            return httpx.Response(
                200,
                json=[
                    {
                        "new_path": "src/Billing/RuleEngine.cs",
                        "old_path": "src/Billing/RuleEngine.cs",
                        "diff": "",
                        "generated_file": False,
                        "too_large": True,
                    }
                ],
            )
        if path.endswith("/refs"):
            return httpx.Response(200, json=[{"type": "branch", "name": "main"}])
        return httpx.Response(404)

    def client_factory(
        connection: IntegrationConnection,
        token: str,
        settings: Settings,
    ) -> GitLabClient:
        return GitLabClient(
            base_url=connection.base_url,
            access_token=token,
            timeout_seconds=settings.gitlab_request_timeout_seconds,
            max_retries=settings.gitlab_max_retries,
            max_concurrency=settings.gitlab_max_concurrency_per_host,
            backoff_base_seconds=0.0,
            transport=httpx.MockTransport(handler),
        )

    # First sync run indexes all 3 commits' diffs and applies default exclusions.
    async with session_factory() as session:
        service = SyncService(session, test_settings, client_factory=client_factory)
        batch = await service.enqueue_runs(
            SyncRunCreateRequest(project_ids=[project_id], trigger="manual")
        )
        run_result = await service.execute_run(batch.runs[0].id, worker_id="test-worker")
        assert run_result is not None
        assert run_result.status == "succeeded"

    assert len(diff_calls) == 3

    async with session_factory() as session:
        rows = {
            c.sha: c
            for c in (await session.execute(select(Commit).options(selectinload(Commit.files))))
            .scalars()
            .all()
        }
        # Mixed commit: only InvoiceService.cs (+3 / -1) counted; migration, too_large lockfile,
        # and GitLab-generated ClientProxy.cs are all excluded, while raw stats remain preserved.
        assert rows[sha_mixed].files_indexed is True
        assert rows[sha_mixed].additions == 3
        assert rows[sha_mixed].deletions == 1
        assert rows[sha_mixed].raw_additions == 5204
        assert rows[sha_mixed].raw_deletions == 11
        assert len(rows[sha_mixed].files) == 4

        # Commit with only generated files has 0 effective lines.
        assert rows[sha_only_generated].additions == 0
        assert rows[sha_only_generated].deletions == 0
        assert rows[sha_only_generated].raw_additions == 400

        # Non-excluded too_large source file falls back to GitLab raw commit stats.
        assert rows[sha_large_real].additions == 900
        assert rows[sha_large_real].deletions == 50

    # Second overlapping sync must NOT re-fetch /diff and must preserve filtered counts.
    async with session_factory() as session:
        service = SyncService(session, test_settings, client_factory=client_factory)
        batch = await service.enqueue_runs(
            SyncRunCreateRequest(project_ids=[project_id], trigger="manual")
        )
        await service.execute_run(batch.runs[0].id, worker_id="test-worker")

    assert len(diff_calls) == 3

    # Commit detail API exposes raw vs. excluded totals and ordered file breakdown.
    detail_resp = await client.get(
        f"/api/v1/projects/{project_id}/commits/{sha_mixed}",
        headers=viewer_headers,
    )
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["added"] == 3
    assert detail["removed"] == 1
    assert detail["raw_added"] == 5204
    assert detail["excluded_added"] == 5201
    assert detail["files_indexed"] is True
    assert len(detail["files"]) == 4
    assert detail["files"][0]["file_path"] == "src/Billing/InvoiceService.cs"
    assert detail["files"][0]["is_excluded"] is False

    # Viewer can read global settings, but cannot modify or recalculate.
    get_resp = await client.get("/api/v1/settings/file-exclusions", headers=viewer_headers)
    assert get_resp.status_code == 200
    settings_data = get_resp.json()
    assert settings_data["indexed_commits"] == 3
    assert settings_data["total_commits"] == 3
    assert "**/packages.lock.json" in settings_data["patterns"]

    forbidden_put = await client.put(
        "/api/v1/settings/file-exclusions",
        headers=viewer_headers,
        json={"patterns": [], "exclude_gitlab_generated": False},
    )
    assert forbidden_put.status_code == 403

    # Admin updates global settings: stop excluding Migrations -> mixed commit immediately updates!
    new_global_patterns = [p for p in settings_data["patterns"] if p != "**/*Migrations/*.cs"]
    put_resp = await client.put(
        "/api/v1/settings/file-exclusions",
        headers=admin_headers,
        json={
            "patterns": new_global_patterns,
            "exclude_gitlab_generated": True,
            "recalculate": True,
        },
    )
    assert put_resp.status_code == 200
    put_body = put_resp.json()
    assert put_body["recalculated_commits"] == 3
    assert put_body["updated_commits"] == 1

    detail_after_global = (
        await client.get(
            f"/api/v1/projects/{project_id}/commits/{sha_mixed}",
            headers=viewer_headers,
        )
    ).json()
    assert detail_after_global["added"] == 203  # 3 (InvoiceService) + 200 (Migration)
    assert detail_after_global["removed"] == 1

    # Per-project override ("extend") re-excludes Migrations for this project only and
    # disables GitLab generated_file exclusion for this project.
    patch_resp = await client.patch(
        f"/api/v1/projects/{project_id}",
        headers=admin_headers,
        json={
            "file_exclusion_mode": "extend",
            "file_exclusion_patterns": ["**/*Migrations/*.cs"],
            "exclude_gitlab_generated_override": False,
        },
    )
    assert patch_resp.status_code == 200
    patched_proj = patch_resp.json()
    assert patched_proj["file_exclusion_mode"] == "extend"
    assert patched_proj["file_exclusion_patterns"] == ["**/*Migrations/*.cs"]
    assert patched_proj["exclude_gitlab_generated_override"] is False

    # Migration is excluded again, while ClientProxy.cs (+1/-10, generated_file=True) is counted.
    detail_after_extend = (
        await client.get(
            f"/api/v1/projects/{project_id}/commits/{sha_mixed}",
            headers=viewer_headers,
        )
    ).json()
    assert detail_after_extend["added"] == 4  # 3 + 1
    assert detail_after_extend["removed"] == 11  # 1 + 10

    # Per-project "override" with empty patterns counts OpenAPI and HTML handbook files too.
    override_resp = await client.patch(
        f"/api/v1/projects/{project_id}",
        headers=admin_headers,
        json={
            "file_exclusion_mode": "override",
            "file_exclusion_patterns": [],
            "exclude_gitlab_generated_override": False,
        },
    )
    assert override_resp.status_code == 200
    detail_generated_commit = (
        await client.get(
            f"/api/v1/projects/{project_id}/commits/{sha_only_generated}",
            headers=viewer_headers,
        )
    ).json()
    assert detail_generated_commit["added"] == 7  # 4 (openapi) + 3 (html)
    assert detail_generated_commit["removed"] == 2

    # Explicit recalculate endpoint succeeds for admin.
    recalc_resp = await client.post(
        "/api/v1/settings/file-exclusions/recalculate",
        headers=admin_headers,
        json={"project_id": str(project_id)},
    )
    assert recalc_resp.status_code == 200
    assert recalc_resp.json()["recalculated_commits"] == 3


async def test_group_and_subgroup_file_exclusion_cascade_and_recalculation(
    api_client: AsyncClient,
    seeded_users: dict[str, dict[str, str]],
    session_factory: async_sessionmaker[AsyncSession],
    test_settings: Settings,
) -> None:
    """Verify Global -> Parent Group -> Subgroup -> Project exclusion cascade and recalculation."""
    admin_headers = seeded_users["admin"]
    viewer_headers = seeded_users["viewer"]

    async with session_factory() as session:
        cipher = CredentialCipher(test_settings)
        conn = IntegrationConnection(
            provider="gitlab",
            name="ACME GitLab",
            base_url="https://gitlab.example.com",
            encrypted_credential=cipher.encrypt("glpat-group-cascade"),
            status="connected",
            is_active=True,
        )
        session.add(conn)
        await session.flush()

        root_group = GitLabGroup(
            connection_id=conn.id,
            gitlab_group_id=100,
            parent_gitlab_group_id=None,
            name="GSFTech",
            path="gsftech",
            full_path="gsftech",
            web_url="https://gitlab.example.com/gsftech",
        )
        platform_group = GitLabGroup(
            connection_id=conn.id,
            gitlab_group_id=200,
            parent_gitlab_group_id=100,
            name="Unified Security Platform",
            path="unified-security-platform",
            full_path="gsftech/unified-security-platform",
            web_url="https://gitlab.example.com/gsftech/unified-security-platform",
        )
        other_group = GitLabGroup(
            connection_id=conn.id,
            gitlab_group_id=300,
            parent_gitlab_group_id=100,
            name="Other Products",
            path="other",
            full_path="gsftech/other",
            web_url="https://gitlab.example.com/gsftech/other",
        )
        session.add_all([root_group, platform_group, other_group])
        await session.flush()

        proj_repo = ProjectRepository(session)
        proj_platform = await proj_repo.create(
            connection_id=conn.id,
            gitlab_project_id=201,
            gitlab_group_id=200,
            name="Auth Backend",
            repository_path="gsftech/unified-security-platform/auth-backend",
            description=None,
            web_url="https://gitlab.example.com/gsftech/unified-security-platform/auth-backend",
            default_branch="main",
            color="#603fe1",
            is_active=True,
        )
        proj_other = await proj_repo.create(
            connection_id=conn.id,
            gitlab_project_id=301,
            gitlab_group_id=300,
            name="Other App",
            repository_path="gsftech/other/other-app",
            description=None,
            web_url="https://gitlab.example.com/gsftech/other/other-app",
            default_branch="main",
            color="#0e8a6d",
            is_active=True,
        )

        now = datetime(2026, 12, 10, 9, 0, tzinfo=UTC)
        sha_platform = "d" * 40
        sha_other = "e" * 40
        for proj, sha in ((proj_platform, sha_platform), (proj_other, sha_other)):
            commit = Commit(
                project_id=proj.id,
                sha=sha,
                author_name="Dennis",
                author_email="dennis@acme.com",
                authored_at=now,
                committed_at=now,
                report_date=date(2026, 12, 10),
                title="Feature with handbook and custom generated file",
                message="Feature with handbook and custom generated file",
                parent_count=1,
                additions=160,
                deletions=0,
                raw_additions=160,
                raw_deletions=0,
                files_indexed=True,
                web_url=f"{proj.web_url}/-/commit/{sha}",
            )
            session.add(commit)
            await session.flush()
            session.add_all(
                [
                    CommitFile(
                        commit_id=commit.id,
                        file_path="src/service.py",
                        additions=10,
                        deletions=0,
                        is_generated=False,
                        is_excluded=False,
                    ),
                    CommitFile(
                        commit_id=commit.id,
                        file_path="docs/show-me-html/guide.html",
                        additions=50,
                        deletions=0,
                        is_generated=False,
                        is_excluded=False,
                    ),
                    CommitFile(
                        commit_id=commit.id,
                        file_path="src/CustomGen/client.py",
                        additions=100,
                        deletions=0,
                        is_generated=False,
                        is_excluded=False,
                    ),
                ]
            )
        await session.commit()
        root_group_id = root_group.id
        platform_group_id = platform_group.id
        proj_platform_id = proj_platform.id
        proj_other_id = proj_other.id

    # Viewer cannot update group exclusion rules.
    forbidden = await api_client.patch(
        f"/api/v1/projects/groups/{root_group_id}",
        headers=viewer_headers,
        json={
            "file_exclusion_mode": "extend",
            "file_exclusion_patterns": ["docs/show-me-html/*.html"],
        },
    )
    assert forbidden.status_code == 403

    # Root group extends global rules with docs/show-me-html/*.html -> cascades to BOTH subgroups.
    root_resp = await api_client.patch(
        f"/api/v1/projects/groups/{root_group_id}",
        headers=admin_headers,
        json={
            "file_exclusion_mode": "extend",
            "file_exclusion_patterns": ["docs/show-me-html/*.html"],
        },
    )
    assert root_resp.status_code == 200
    root_body = root_resp.json()
    assert root_body["file_exclusion_mode"] == "extend"
    assert root_body["affected_projects"] == 2
    assert root_body["recalculated_commits"] == 2
    assert root_body["updated_commits"] == 2

    p1 = (
        await api_client.get(
            f"/api/v1/projects/{proj_platform_id}/commits/{sha_platform}",
            headers=viewer_headers,
        )
    ).json()
    p2 = (
        await api_client.get(
            f"/api/v1/projects/{proj_other_id}/commits/{sha_other}",
            headers=viewer_headers,
        )
    ).json()
    assert p1["added"] == 110  # 10 + 100 (50 html excluded by root group)
    assert p2["added"] == 110

    # Subgroup extends parent group rules with CustomGen/ -> only platform project updates.
    sub_resp = await api_client.patch(
        f"/api/v1/projects/groups/{platform_group_id}",
        headers=admin_headers,
        json={
            "file_exclusion_mode": "extend",
            "file_exclusion_patterns": ["CustomGen/"],
        },
    )
    assert sub_resp.status_code == 200
    sub_body = sub_resp.json()
    assert sub_body["affected_projects"] == 1
    assert sub_body["recalculated_commits"] == 1
    assert sub_body["updated_commits"] == 1

    p1_after_sub = (
        await api_client.get(
            f"/api/v1/projects/{proj_platform_id}/commits/{sha_platform}",
            headers=viewer_headers,
        )
    ).json()
    p2_after_sub = (
        await api_client.get(
            f"/api/v1/projects/{proj_other_id}/commits/{sha_other}",
            headers=viewer_headers,
        )
    ).json()
    assert p1_after_sub["added"] == 10  # both html (root) and CustomGen/ (subgroup) excluded
    assert p2_after_sub["added"] == 110  # unaffected sibling group

    # Subgroup overrides parent rules completely with empty list -> platform project counts all 160.
    override_resp = await api_client.patch(
        f"/api/v1/projects/groups/{platform_group_id}",
        headers=admin_headers,
        json={
            "file_exclusion_mode": "override",
            "file_exclusion_patterns": [],
            "exclude_gitlab_generated_override": False,
        },
    )
    assert override_resp.status_code == 200
    p1_override = (
        await api_client.get(
            f"/api/v1/projects/{proj_platform_id}/commits/{sha_platform}",
            headers=viewer_headers,
        )
    ).json()
    assert p1_override["added"] == 160
