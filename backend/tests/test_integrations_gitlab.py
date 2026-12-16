"""Tests for GitLab integrations API and async GitLabClient using httpx.MockTransport."""

import asyncio
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from app.core.config import Settings
from app.core.exceptions import UpstreamError
from app.domains.integrations.gitlab.client import GitLabClient
from app.domains.integrations.models import IntegrationConnection
from tests.conftest import make_test_client


async def test_gitlab_client_pagination_retry_and_missing_stats_fallback() -> None:
    """Verify multi-page Link/x-next-page pagination, 429 retry, and single-commit stat fallback."""
    calls: dict[str, int] = {"page1": 0, "single": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        page = request.url.params.get("page")

        if path.endswith("/repository/branches"):
            return httpx.Response(200, json=[{"name": "main"}])

        if path.endswith("/repository/commits") and not page:
            calls["page1"] += 1
            if calls["page1"] == 1:
                return httpx.Response(429, headers={"Retry-After": "0"})
            return httpx.Response(
                200,
                headers={"x-next-page": "2"},
                json=[
                    {
                        "id": "a" * 40,
                        "title": "First commit",
                        "message": "First commit",
                        "author_name": "Dennis",
                        "author_email": "dennis@acme.com",
                        "authored_date": "2026-11-26T06:00:00Z",
                        "committed_date": "2026-11-26T06:00:00Z",
                        "parent_ids": ["0" * 40],
                        "stats": {"additions": 40, "deletions": 10},
                        "web_url": "https://gitlab.com/acme/repo/-/commit/" + ("a" * 40),
                    }
                ],
            )

        if path.endswith("/repository/commits") and page == "2":
            # Missing stats triggers fallback to single commit endpoint.
            return httpx.Response(
                200,
                headers={"x-next-page": ""},
                json=[
                    {
                        "id": "b" * 40,
                        "title": "Second commit without list stats",
                        "message": "Second commit without list stats",
                        "author_name": "Ali",
                        "author_email": "ali@acme.com",
                        "authored_date": "2026-11-26T07:00:00Z",
                        "committed_date": "2026-11-26T07:00:00Z",
                        "parent_ids": ["a" * 40],
                    }
                ],
            )

        if path.endswith(f"/repository/commits/{'b' * 40}"):
            calls["single"] += 1
            return httpx.Response(
                200,
                json={
                    "id": "b" * 40,
                    "title": "Second commit without list stats",
                    "message": "Second commit without list stats",
                    "author_name": "Ali",
                    "author_email": "ali@acme.com",
                    "authored_date": "2026-11-26T07:00:00Z",
                    "committed_date": "2026-11-26T07:00:00Z",
                    "parent_ids": ["a" * 40],
                    "stats": {"additions": 25, "deletions": 5},
                    "web_url": "https://gitlab.com/acme/repo/-/commit/" + ("b" * 40),
                },
            )

        return httpx.Response(404)

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test-token",
        backoff_base_seconds=0.0,
        transport=httpx.MockTransport(handler),
    )
    commits = await client.list_commits(101)
    assert len(commits) == 2
    assert calls["page1"] == 2
    assert calls["single"] == 1
    assert commits[0].additions == 40
    assert commits[1].additions == 25
    assert commits[1].deletions == 5


async def test_gitlab_client_raises_when_stats_remain_missing() -> None:
    """Missing commit statistics must never be silently stored as zero."""

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/repository/branches"):
            return httpx.Response(200, json=[{"name": "main"}])
        if request.url.path.endswith("/repository/commits"):
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "c" * 40,
                        "title": "Missing stats",
                        "message": "Missing stats",
                        "author_name": "Dennis",
                        "author_email": "dennis@acme.com",
                        "authored_date": "2026-11-26T06:00:00Z",
                        "committed_date": "2026-11-26T06:00:00Z",
                        "parent_ids": [],
                    }
                ],
            )
        return httpx.Response(
            200,
            json={
                "id": "c" * 40,
                "title": "Missing stats",
                "message": "Missing stats",
                "author_name": "Dennis",
                "author_email": "dennis@acme.com",
                "authored_date": "2026-11-26T06:00:00Z",
                "committed_date": "2026-11-26T06:00:00Z",
                "parent_ids": [],
            },
        )

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test-token",
        backoff_base_seconds=0.0,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(UpstreamError) as exc_info:
        await client.list_commits(101)
    assert exc_info.value.code == "gitlab_missing_commit_stats"


def _commit_payload(sha: str) -> dict[str, object]:
    """Build a minimal GitLab commit list entry with valid stats."""
    return {
        "id": sha,
        "title": f"Commit {sha[:7]}",
        "message": f"Commit {sha[:7]}",
        "author_name": "Dennis",
        "author_email": "dennis@acme.com",
        "authored_date": "2026-11-26T06:00:00Z",
        "committed_date": "2026-11-26T06:00:00Z",
        "parent_ids": [],
        "stats": {"additions": 1, "deletions": 0},
    }


async def test_gitlab_client_all_refs_pages_each_branch_and_deduplicates() -> None:
    """All-refs sync must page per branch, never send all=true, and drop shared commits."""
    commit_requests: list[tuple[str | None, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        params = request.url.params
        page = params.get("page")

        if path.endswith("/repository/branches"):
            if page == "2":
                return httpx.Response(200, json=[{"name": "feature/x"}])
            return httpx.Response(200, headers={"x-next-page": "2"}, json=[{"name": "main"}])

        if path.endswith("/repository/commits"):
            assert "all" not in params
            ref = params.get("ref_name")
            commit_requests.append((ref, page))
            if ref == "main" and not page:
                return httpx.Response(
                    200,
                    headers={"x-next-page": "2"},
                    json=[_commit_payload("a" * 40), _commit_payload("b" * 40)],
                )
            if ref == "main" and page == "2":
                return httpx.Response(200, json=[_commit_payload("c" * 40)])
            if ref == "feature/x":
                # "b" is reachable from both branches and must be returned once.
                return httpx.Response(
                    200, json=[_commit_payload("d" * 40), _commit_payload("b" * 40)]
                )

        return httpx.Response(404)

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test-token",
        transport=httpx.MockTransport(handler),
    )
    commits = await client.list_commits(101, all_refs=True)

    assert [c.sha[0] for c in commits] == ["a", "b", "c", "d"]
    assert commit_requests == [("main", None), ("main", "2"), ("feature/x", None)]
    by_sha = {c.sha: c for c in commits}
    assert by_sha["a" * 40].branches == ["main"]
    assert by_sha["b" * 40].branches == ["feature/x", "main"]
    assert by_sha["c" * 40].branches == ["main"]
    assert by_sha["d" * 40].branches == ["feature/x"]


async def test_gitlab_client_single_ref_skips_branch_listing() -> None:
    """With all_refs disabled the client fetches only the given ref."""
    requested_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested_paths.append(request.url.path)
        if request.url.path.endswith("/repository/commits"):
            assert request.url.params.get("ref_name") == "develop"
            return httpx.Response(200, json=[_commit_payload("e" * 40)])
        return httpx.Response(404)

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test-token",
        transport=httpx.MockTransport(handler),
    )
    commits = await client.list_commits(101, all_refs=False, ref_name="develop")

    assert len(commits) == 1
    assert requested_paths == ["/api/v4/projects/101/repository/commits"]


async def test_integrations_crud_blank_token_preservation_and_discovery(
    db_engine: object,
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify GitLab connection CRUD, write-only token handling, test endpoint, and discovery."""
    _ = db_engine
    seen_tokens: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_tokens.append(request.headers.get("PRIVATE-TOKEN", ""))
        if request.url.path == "/api/v4/version":
            return httpx.Response(200, json={"version": "17.6.0"})
        if request.url.path == "/api/v4/projects":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 501,
                        "name": "Face Recognition",
                        "path_with_namespace": "acme/fr-processing-worker",
                        "description": "Worker",
                        "web_url": "https://gitlab.com/acme/fr-processing-worker",
                        "default_branch": "main",
                    }
                ],
            )
        return httpx.Response(404)

    def factory(
        connection: IntegrationConnection,
        token: str,
        settings: Settings,
    ) -> GitLabClient:
        return GitLabClient(
            base_url=connection.base_url,
            access_token=token,
            timeout_seconds=settings.gitlab_request_timeout_seconds,
            backoff_base_seconds=0.0,
            transport=httpx.MockTransport(handler),
        )

    admin_headers = seeded_users["admin"]
    async with make_test_client(test_settings, gitlab_client_factory=factory) as client:
        create_resp = await client.post(
            "/api/v1/integrations/gitlab",
            headers=admin_headers,
            json={
                "name": "ACME GitLab",
                "base_url": "https://gitlab.example.com/",
                "access_token": "glpat-original-secret",
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.json()
        assert created["base_url"] == "https://gitlab.example.com"
        assert "access_token" not in created
        assert "encrypted_credential" not in created
        assert "glpat-original-secret" not in create_resp.text

        # Blank access_token on PATCH must keep the existing credential intact.
        patch_resp = await client.patch(
            f"/api/v1/integrations/gitlab/{created['id']}",
            headers=admin_headers,
            json={"name": "ACME GitLab Prod", "access_token": "   "},
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["name"] == "ACME GitLab Prod"

        test_resp = await client.post(
            f"/api/v1/integrations/gitlab/{created['id']}/test",
            headers=admin_headers,
        )
        assert test_resp.status_code == 200
        assert test_resp.json()["ok"] is True
        assert test_resp.json()["status"] == "connected"
        assert test_resp.json()["gitlab_version"] == "17.6.0"
        assert seen_tokens[-1] == "glpat-original-secret"

        providers_resp = await client.get("/api/v1/integrations/providers", headers=admin_headers)
        assert providers_resp.status_code == 200
        gitlab_card = providers_resp.json()["items"][0]
        assert gitlab_card["configured_count"] == 1
        assert gitlab_card["connected_count"] == 1

        discover_resp = await client.get(
            f"/api/v1/integrations/gitlab/{created['id']}/projects",
            headers=admin_headers,
        )
        assert discover_resp.status_code == 200
        discovered = discover_resp.json()["items"]
        assert len(discovered) == 1
        assert discovered[0]["gitlab_project_id"] == 501
        assert discovered[0]["already_tracked"] is False


async def test_gitlab_groups_bulk_track_and_moved_project_metadata_sync(
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify group discovery, bulk group tracking, and metadata refresh when projects move."""
    moved = {"flag": False}

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/api/v4/groups":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 10,
                        "parent_id": None,
                        "name": "GSFTech",
                        "path": "gsftech",
                        "full_path": "gsftech",
                        "web_url": "https://gitlab.example.com/groups/gsftech",
                    },
                    {
                        "id": 20,
                        "parent_id": 10,
                        "name": "ecaCentral",
                        "path": "ecacentral",
                        "full_path": "gsftech/cloud/ecacentral",
                        "web_url": "https://gitlab.example.com/groups/gsftech/cloud/ecacentral",
                    },
                    {
                        "id": 30,
                        "parent_id": 10,
                        "name": "Unified Security Platform",
                        "path": "unified-security-platform",
                        "full_path": "gsftech/unified-security-platform",
                        "web_url": "https://gitlab.example.com/groups/gsftech/unified-security-platform",
                    },
                ],
            )
        if path == "/api/v4/groups/20/projects":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 701,
                        "name": "Gsf.Central.Core",
                        "path": "Gsf.Central.Core",
                        "path_with_namespace": "gsftech/cloud/ecacentral/Gsf.Central.Core",
                        "web_url": "https://gitlab.example.com/gsftech/cloud/ecacentral/Gsf.Central.Core",
                        "default_branch": "main",
                        "archived": False,
                        "namespace": {
                            "id": 20,
                            "kind": "group",
                            "full_path": "gsftech/cloud/ecacentral",
                        },
                    },
                    {
                        "id": 702,
                        "name": "Archived Repo",
                        "path": "archived-repo",
                        "path_with_namespace": "gsftech/cloud/ecacentral/archived-repo",
                        "web_url": "https://gitlab.example.com/gsftech/cloud/ecacentral/archived-repo",
                        "default_branch": "main",
                        "archived": True,
                        "namespace": {
                            "id": 20,
                            "kind": "group",
                            "full_path": "gsftech/cloud/ecacentral",
                        },
                    },
                    {
                        "id": 703,
                        "name": "Deleting Repo",
                        "path": "old-repo-deletion_scheduled-999",
                        "path_with_namespace": (
                            "gsftech/cloud/ecacentral/old-repo-deletion_scheduled-999"
                        ),
                        "web_url": (
                            "https://gitlab.example.com/gsftech/cloud/ecacentral/"
                            "old-repo-deletion_scheduled-999"
                        ),
                        "default_branch": "main",
                        "archived": False,
                        "namespace": {
                            "id": 20,
                            "kind": "group",
                            "full_path": "gsftech/cloud/ecacentral",
                        },
                    },
                ],
            )
        if path == "/api/v4/projects":
            if moved["flag"]:
                return httpx.Response(
                    200,
                    json=[
                        {
                            "id": 701,
                            "name": "Gsf.Central.Core",
                            "path": "Gsf.Central.Core",
                            "path_with_namespace": (
                                "gsftech/unified-security-platform/Gsf.Central.Core"
                            ),
                            "web_url": (
                                "https://gitlab.example.com/gsftech/unified-security-platform/"
                                "Gsf.Central.Core"
                            ),
                            "default_branch": "develop",
                            "archived": False,
                            "namespace": {
                                "id": 30,
                                "kind": "group",
                                "full_path": "gsftech/unified-security-platform",
                            },
                        }
                    ],
                )
            return httpx.Response(200, json=[])
        return httpx.Response(404)

    def factory(
        connection: IntegrationConnection,
        token: str,
        settings: Settings,
    ) -> GitLabClient:
        return GitLabClient(
            base_url=connection.base_url,
            access_token=token,
            timeout_seconds=settings.gitlab_request_timeout_seconds,
            backoff_base_seconds=0.0,
            transport=httpx.MockTransport(handler),
        )

    admin_headers = seeded_users["admin"]
    viewer_headers = seeded_users["viewer"]
    async with make_test_client(test_settings, gitlab_client_factory=factory) as client:
        conn = (
            await client.post(
                "/api/v1/integrations/gitlab",
                headers=admin_headers,
                json={
                    "name": "GSF GitLab",
                    "base_url": "https://gitlab.example.com",
                    "access_token": "glpat-group-secret",
                },
            )
        ).json()

        # Discover groups caches them in gitlab_groups.
        groups_resp = await client.get(
            f"/api/v1/integrations/gitlab/{conn['id']}/groups",
            headers=admin_headers,
        )
        assert groups_resp.status_code == 200
        assert len(groups_resp.json()["items"]) == 3

        # Viewers can read cached groups from /api/v1/projects/groups.
        viewer_groups = await client.get("/api/v1/projects/groups", headers=viewer_headers)
        assert viewer_groups.status_code == 200
        assert [g["full_path"] for g in viewer_groups.json()["items"]] == [
            "gsftech",
            "gsftech/cloud/ecacentral",
            "gsftech/unified-security-platform",
        ]

        # Bulk-track group 20 skips archived (702) and deletion-scheduled (703).
        track_resp = await client.post(
            f"/api/v1/integrations/gitlab/{conn['id']}/groups/20/track",
            headers=admin_headers,
            json={"include_subgroups": True},
        )
        assert track_resp.status_code == 200
        track_body = track_resp.json()
        assert track_body["tracked_count"] == 1
        assert track_body["skipped_count"] == 2
        project_id = track_body["created_project_ids"][0]

        # Admin customizes display name and color; metadata sync must preserve them.
        patch_resp = await client.patch(
            f"/api/v1/projects/{project_id}",
            headers=admin_headers,
            json={"name": "Central Core Custom", "color": "#159b89"},
        )
        assert patch_resp.status_code == 200

        # Simulate repo 701 moving from group 20 -> group 30 and switching default branch.
        moved["flag"] = True
        sync_resp = await client.post(
            f"/api/v1/integrations/gitlab/{conn['id']}/sync-metadata",
            headers=admin_headers,
        )
        assert sync_resp.status_code == 200
        assert sync_resp.json()["projects_moved"] == 1
        assert sync_resp.json()["projects_updated"] == 1

        projs = (await client.get("/api/v1/projects", headers=viewer_headers)).json()["items"]
        assert len(projs) == 1
        p = projs[0]
        assert p["name"] == "Central Core Custom"
        assert p["color"] == "#159b89"
        assert p["gitlab_group_id"] == 30
        assert p["repository_path"] == "gsftech/unified-security-platform/Gsf.Central.Core"
        assert p["default_branch"] == "develop"


async def test_gitlab_client_omits_simple_so_archived_and_deletion_fields_are_parsed() -> None:
    """Verify project discovery and group listing omit simple=true and parse inactive flags."""
    captured_params: list[tuple[str, dict[str, str]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        captured_params.append((request.url.path, params))
        if request.url.path == "/api/v4/groups/20/projects":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 801,
                        "name": "Active Service",
                        "path": "active-service",
                        "path_with_namespace": "gsftech/unified/active-service",
                        "web_url": "https://gitlab.example.com/gsftech/unified/active-service",
                        "default_branch": "main",
                        "archived": False,
                        "marked_for_deletion_on": None,
                        "namespace": {"id": 20, "kind": "group", "full_path": "gsftech/unified"},
                    },
                    {
                        "id": 802,
                        "name": "Archived Service",
                        "path": "archived-service",
                        "path_with_namespace": "gsftech/unified/archived-service",
                        "web_url": "https://gitlab.example.com/gsftech/unified/archived-service",
                        "default_branch": "main",
                        "archived": True,
                        "namespace": {"id": 20, "kind": "group", "full_path": "gsftech/unified"},
                    },
                    {
                        "id": 803,
                        "name": "Pending Delete",
                        "path": "pending-delete",
                        "path_with_namespace": "gsftech/unified/pending-delete",
                        "web_url": "https://gitlab.example.com/gsftech/unified/pending-delete",
                        "default_branch": "main",
                        "archived": False,
                        "marked_for_deletion_on": "2026-12-22",
                        "namespace": {"id": 20, "kind": "group", "full_path": "gsftech/unified"},
                    },
                ],
            )
        if request.url.path == "/api/v4/projects":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 804,
                        "name": "Scheduled Delete",
                        "path": "scheduled-delete",
                        "path_with_namespace": "gsftech/unified/scheduled-delete",
                        "web_url": "https://gitlab.example.com/gsftech/unified/scheduled-delete",
                        "default_branch": "main",
                        "archived": False,
                        "deletion_scheduled_at": "2026-12-25",
                        "namespace": {"id": 20, "kind": "group", "full_path": "gsftech/unified"},
                    }
                ],
            )
        if request.url.path == "/api/v4/projects/802":
            return httpx.Response(
                200,
                json={
                    "id": 802,
                    "name": "Archived Service",
                    "path": "archived-service",
                    "path_with_namespace": "gsftech/unified/archived-service",
                    "web_url": "https://gitlab.example.com/gsftech/unified/archived-service",
                    "default_branch": "main",
                    "archived": True,
                    "namespace": {"id": 20, "kind": "group", "full_path": "gsftech/unified"},
                },
            )
        return httpx.Response(404, json={"message": "not found"})

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test",
        transport=httpx.MockTransport(handler),
    )

    group_projects = await client.list_group_projects(20, include_subgroups=False)
    listed_projects = await client.list_projects()
    fetched_project = await client.get_project(802)

    assert [p.archived for p in group_projects] == [False, True, False]
    assert [p.marked_for_deletion for p in group_projects] == [False, False, True]
    assert len(listed_projects) == 1
    assert listed_projects[0].marked_for_deletion is True
    assert fetched_project is not None and fetched_project.archived is True

    group_call = next(
        params for path, params in captured_params if path == "/api/v4/groups/20/projects"
    )
    assert "simple" not in group_call
    assert group_call["include_subgroups"] == "false"

    list_call = next(params for path, params in captured_params if path == "/api/v4/projects")
    assert "simple" not in list_call

    get_call = next(params for path, params in captured_params if path == "/api/v4/projects/802")
    assert "simple" not in get_call


async def test_gitlab_client_skips_stale_non_default_branches() -> None:
    """Branches whose head commit is older than since - 24h are skipped unless default."""
    since = datetime(2026, 12, 16, 0, 0, tzinfo=UTC)
    requested_refs: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/repository/branches"):
            return httpx.Response(
                200,
                json=[
                    {
                        "name": "main",
                        "default": True,
                        "commit": {"committed_date": "2026-11-01T00:00:00Z"},
                    },
                    {
                        "name": "feature/active",
                        "default": False,
                        "commit": {"committed_date": "2026-12-15T12:00:00Z"},
                    },
                    {
                        "name": "feature/stale",
                        "default": False,
                        "commit": {"committed_date": "2026-12-05T00:00:00Z"},
                    },
                    {
                        "name": "feature/unknown",
                        "default": False,
                    },
                ],
            )
        if path.endswith("/repository/commits"):
            ref = request.url.params.get("ref_name")
            requested_refs.append(ref)
            if ref == "feature/active":
                return httpx.Response(200, json=[_commit_payload("f" * 40)])
            return httpx.Response(200, json=[])
        return httpx.Response(404)

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test",
        transport=httpx.MockTransport(handler),
    )
    commits = await client.list_commits(
        101,
        since=since,
        until=since + timedelta(days=1),
        all_refs=True,
        default_branch="main",
    )

    assert requested_refs == ["main", "feature/active", "feature/unknown"]
    assert len(commits) == 1
    assert commits[0].branches == ["feature/active"]


async def test_gitlab_client_proactive_rate_limit_pacing_and_60s_retry_after(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """RateLimit-Remaining <= 2 pauses proactively and Retry-After honors up to 60 seconds."""
    import time

    sleep_calls: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)

    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return httpx.Response(
                200,
                headers={
                    "RateLimit-Remaining": "1",
                    "RateLimit-Reset": str(int(time.time()) + 8),
                },
                json={"version": "17.6.0"},
            )
        return httpx.Response(200, json=[])

    client = GitLabClient(
        base_url="https://gitlab.example.com",
        access_token="glpat-test",
        transport=httpx.MockTransport(handler),
    )
    assert client._retry_delay(httpx.Response(429, headers={"Retry-After": "45"}), 0) == 45.0
    assert client._retry_delay(httpx.Response(429, headers={"Retry-After": "120"}), 0) == 60.0

    async with client._build_client() as http_client:
        await client._request(http_client, "GET", "/api/v4/version")
        await client._request(http_client, "GET", "/api/v4/projects")

    assert any(delay > 1.0 for delay in sleep_calls)
