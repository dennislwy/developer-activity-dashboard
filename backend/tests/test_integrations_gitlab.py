"""Tests for GitLab integrations API and async GitLabClient using httpx.MockTransport."""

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
                        "author_email": "dennis@gsfcorp.com",
                        "authored_date": "2026-11-26T06:00:00Z",
                        "committed_date": "2026-11-26T06:00:00Z",
                        "parent_ids": ["0" * 40],
                        "stats": {"additions": 40, "deletions": 10},
                        "web_url": "https://gitlab.example.com/gsf/repo/-/commit/" + ("a" * 40),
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
                        "author_name": "Yew Soon",
                        "author_email": "yew.soon@gsfcorp.com",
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
                    "author_name": "Yew Soon",
                    "author_email": "yew.soon@gsfcorp.com",
                    "authored_date": "2026-11-26T07:00:00Z",
                    "committed_date": "2026-11-26T07:00:00Z",
                    "parent_ids": ["a" * 40],
                    "stats": {"additions": 25, "deletions": 5},
                    "web_url": "https://gitlab.example.com/gsf/repo/-/commit/" + ("b" * 40),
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
        if request.url.path.endswith("/repository/commits"):
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "c" * 40,
                        "title": "Missing stats",
                        "message": "Missing stats",
                        "author_name": "Dennis",
                        "author_email": "dennis@gsfcorp.com",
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
                "author_email": "dennis@gsfcorp.com",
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
                        "path_with_namespace": "gsf/fr-processing-worker",
                        "description": "Worker",
                        "web_url": "https://gitlab.example.com/gsf/fr-processing-worker",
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
                "name": "GSF GitLab",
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
            json={"name": "GSF GitLab Prod", "access_token": "   "},
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["name"] == "GSF GitLab Prod"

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
