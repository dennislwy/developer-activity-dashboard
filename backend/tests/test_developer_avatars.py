"""Integration tests for developer avatar image upload, serving, validation, and removal."""

import base64
import uuid
from datetime import UTC, date, datetime

import httpx

from app.core.config import Settings
from app.db.session import create_engine_from_url, create_session_factory
from app.domains.commits.models import Commit
from app.domains.integrations.gitlab.client import GitLabClient
from app.domains.integrations.models import IntegrationConnection
from tests.conftest import make_test_client

# Minimal valid 1x1 transparent PNG (67 bytes).
_VALID_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)


def _to_data_uri(raw: bytes, mime: str = "image/png") -> str:
    return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"


async def test_developer_avatar_upload_serve_remove_and_validation(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify avatar upload, 200 KB and format limits, binary serving, and removal."""
    admin_headers = seeded_users["admin"]
    viewer_headers = seeded_users["viewer"]

    create_resp = await api_client.post(
        "/api/v1/developers",
        headers=admin_headers,
        json={"display_name": "Alice Tan", "role": "Engineer", "color": "#4d15c9"},
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    dev_id = created["id"]
    assert created["avatar_url"] is None

    # No avatar uploaded yet -> 404.
    missing_resp = await api_client.get(f"/api/v1/developers/{dev_id}/avatar")
    assert missing_resp.status_code == 404

    # Viewer cannot upload or remove avatars.
    viewer_put = await api_client.put(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=viewer_headers,
        json={"image_data": _to_data_uri(_VALID_PNG_BYTES)},
    )
    assert viewer_put.status_code == 403
    viewer_del = await api_client.delete(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=viewer_headers,
    )
    assert viewer_del.status_code == 403

    # Reject SVG data URIs (XSS guard).
    svg_resp = await api_client.put(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=admin_headers,
        json={"image_data": _to_data_uri(b"<svg></svg>", "image/svg+xml")},
    )
    assert svg_resp.status_code == 422
    assert svg_resp.json()["error"]["code"] == "invalid_avatar_type"

    # Reject mismatched magic bytes claiming image/png.
    spoof_resp = await api_client.put(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=admin_headers,
        json={"image_data": _to_data_uri(b"not-actually-a-png", "image/png")},
    )
    assert spoof_resp.status_code == 422
    assert spoof_resp.json()["error"]["code"] == "invalid_avatar_type"

    # Reject payloads exceeding 200 KB (204,800 bytes).
    oversized_png = _VALID_PNG_BYTES + (b"\x00" * (200 * 1024 - len(_VALID_PNG_BYTES) + 1))
    assert len(oversized_png) == 200 * 1024 + 1
    big_resp = await api_client.put(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=admin_headers,
        json={"image_data": _to_data_uri(oversized_png)},
    )
    assert big_resp.status_code == 422
    assert big_resp.json()["error"]["code"] == "avatar_too_large"

    # Upload valid PNG -> returns updated Developer with cache-busted avatar_url.
    upload_resp = await api_client.put(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=admin_headers,
        json={"image_data": _to_data_uri(_VALID_PNG_BYTES)},
    )
    assert upload_resp.status_code == 200
    uploaded = upload_resp.json()
    avatar_url = uploaded["avatar_url"]
    assert avatar_url is not None
    assert avatar_url.startswith(f"/api/v1/developers/{dev_id}/avatar?v=")

    # Serve raw PNG bytes with safe headers.
    img_resp = await api_client.get(avatar_url)
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"] == "image/png"
    assert img_resp.headers["x-content-type-options"] == "nosniff"
    assert "etag" in img_resp.headers
    assert img_resp.content == _VALID_PNG_BYTES

    # Developer listing includes the avatar_url.
    list_resp = await api_client.get("/api/v1/developers", headers=viewer_headers)
    assert list_resp.status_code == 200
    listed = next(item for item in list_resp.json()["items"] if item["id"] == dev_id)
    assert listed["avatar_url"] == avatar_url

    # Remove avatar -> avatar_url becomes None and GET returns 404.
    remove_resp = await api_client.delete(
        f"/api/v1/developers/{dev_id}/avatar",
        headers=admin_headers,
    )
    assert remove_resp.status_code == 200
    assert remove_resp.json()["avatar_url"] is None

    after_del = await api_client.get(f"/api/v1/developers/{dev_id}/avatar")
    assert after_del.status_code == 404


async def test_developer_import_gitlab_avatar(
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Verify importing a developer avatar from GitLab via mapped email and token scoping."""
    seen_requests: list[tuple[str, str, bool]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_requests.append(
            (str(request.url.host), request.url.path, "PRIVATE-TOKEN" in request.headers)
        )
        if request.url.path == "/api/v4/avatar":
            assert request.url.params.get("email") == "alice@acme.com"
            assert request.url.params.get("size") == "192"
            return httpx.Response(
                200,
                json={"avatar_url": "/uploads/-/system/user/avatar/42/avatar.png"},
            )
        if request.url.path == "/uploads/-/system/user/avatar/42/avatar.png":
            return httpx.Response(
                200,
                content=_VALID_PNG_BYTES,
                headers={"Content-Type": "image/png"},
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
        # Developer without mapped identities fails with 422 no_developer_identities.
        no_id_dev = await client.post(
            "/api/v1/developers",
            headers=admin_headers,
            json={"display_name": "No Email Dev", "role": "Engineer", "color": "#0e8a6d"},
        )
        assert no_id_dev.status_code == 201
        no_id_import = await client.post(
            f"/api/v1/developers/{no_id_dev.json()['id']}/avatar/gitlab",
            headers=admin_headers,
        )
        assert no_id_import.status_code == 422
        assert no_id_import.json()["error"]["code"] == "no_developer_identities"

        # Configure an active GitLab connection.
        conn_resp = await client.post(
            "/api/v1/integrations/gitlab",
            headers=admin_headers,
            json={
                "name": "Acme GitLab",
                "base_url": "https://gitlab.example.com",
                "access_token": "glpat-secret-avatar-token",
            },
        )
        assert conn_resp.status_code == 201

        dev_resp = await client.post(
            "/api/v1/developers",
            headers=admin_headers,
            json={
                "display_name": "Alice Tan",
                "role": "Engineer",
                "color": "#4d15c9",
                "emails": ["alice@acme.com"],
            },
        )
        assert dev_resp.status_code == 201
        dev_id = dev_resp.json()["id"]

        import_resp = await client.post(
            f"/api/v1/developers/{dev_id}/avatar/gitlab",
            headers=admin_headers,
        )
        assert import_resp.status_code == 200
        avatar_url = import_resp.json()["avatar_url"]
        assert avatar_url is not None
        assert avatar_url.startswith(f"/api/v1/developers/{dev_id}/avatar?v=")

        img_resp = await client.get(avatar_url)
        assert img_resp.status_code == 200
        assert img_resp.headers["content-type"] == "image/png"
        assert img_resp.content == _VALID_PNG_BYTES

    assert ("gitlab.example.com", "/api/v4/avatar", True) in seen_requests
    assert (
        "gitlab.example.com",
        "/uploads/-/system/user/avatar/42/avatar.png",
        True,
    ) in seen_requests


async def test_developer_import_gitlab_avatar_resolves_project_member_and_caches_user_id(
    test_settings: Settings,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Resolve user_id via project members for private emails, fetch /users/{id}, and cache it."""
    seen_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_paths.append(request.url.path)
        if request.url.path == "/api/v4/users" and request.url.params.get("search"):
            # Simulate gitlab.com hiding private emails from /users?search=<email>.
            return httpx.Response(200, json=[])
        if request.url.path == "/api/v4/projects/9178631/members/all":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 299240,
                        "username": "dennislee",
                        "name": "Dennis Lee",
                        "avatar_url": "/uploads/-/system/user/avatar/299240/avatar.png",
                    },
                    {
                        "id": 37709812,
                        "username": "ChunKitWong",
                        "name": "Chun Kit Wong",
                        "avatar_url": "/uploads/-/system/user/avatar/37709812/avatar.png",
                    },
                ],
            )
        if request.url.path == "/api/v4/users/37709812":
            return httpx.Response(
                200,
                json={
                    "id": 37709812,
                    "username": "ChunKitWong",
                    "name": "Chun Kit Wong",
                    "avatar_url": "/uploads/-/system/user/avatar/37709812/avatar.png",
                },
            )
        if request.url.path == "/uploads/-/system/user/avatar/37709812/avatar.png":
            return httpx.Response(
                200,
                content=_VALID_PNG_BYTES,
                headers={"Content-Type": "image/png"},
            )
        if request.url.path == "/api/v4/avatar":
            return httpx.Response(
                200,
                json={"avatar_url": "https://secure.gravatar.com/avatar/identicon"},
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
        conn = (
            await client.post(
                "/api/v1/integrations/gitlab",
                headers=admin_headers,
                json={
                    "name": "GSF GitLab",
                    "base_url": "https://gitlab.example.com",
                    "access_token": "glpat-member-avatar-token",
                },
            )
        ).json()

        proj = (
            await client.post(
                "/api/v1/projects",
                headers=admin_headers,
                json={
                    "connection_id": conn["id"],
                    "gitlab_project_id": 9178631,
                    "name": "GSF.Common",
                    "repository_path": "gsftech/gsf/GSF.Common",
                    "web_url": "https://gitlab.example.com/gsftech/gsf/GSF.Common",
                    "default_branch": "main",
                    "color": "#0072B2",
                },
            )
        ).json()

        dev = (
            await client.post(
                "/api/v1/developers",
                headers=admin_headers,
                json={
                    "display_name": "Chun Kit Wong",
                    "role": "Developer",
                    "color": "#4d15c9",
                    "emails": ["chunkit@gsfcorp.com"],
                },
            )
        ).json()
        dev_id = dev["id"]

        # Seed a commit linking this developer to project 9178631 with reversed author_name.
        engine = create_engine_from_url(test_settings.database_url)
        session_factory = create_session_factory(engine)
        now = datetime(2026, 12, 15, 10, 0, tzinfo=UTC)
        async with session_factory() as session:
            session.add(
                Commit(
                    project_id=uuid.UUID(proj["id"]),
                    sha="a" * 40,
                    author_name="WongChunKit",
                    author_email="chunkit@gsfcorp.com",
                    developer_id=uuid.UUID(dev_id),
                    authored_at=now,
                    committed_at=now,
                    report_date=date(2026, 12, 15),
                    title="feat: common helpers",
                    message="feat: common helpers",
                    parent_count=1,
                    additions=20,
                    deletions=5,
                    stats_complete=True,
                    web_url="https://gitlab.example.com/gsftech/gsf/GSF.Common/-/commit/aaa",
                )
            )
            await session.commit()
        await engine.dispose()

        first_import = await client.post(
            f"/api/v1/developers/{dev_id}/avatar/gitlab",
            headers=admin_headers,
        )
        assert first_import.status_code == 200
        body = first_import.json()
        assert body["avatar_url"] is not None
        assert body["identities"][0]["gitlab_user_id"] == 37709812
        assert "/api/v4/projects/9178631/members/all" in seen_paths
        assert "/api/v4/users/37709812" in seen_paths
        assert "/api/v4/avatar" not in seen_paths

        # Second import uses cached gitlab_user_id directly without re-scanning members.
        seen_paths.clear()
        second_import = await client.post(
            f"/api/v1/developers/{dev_id}/avatar/gitlab",
            headers=admin_headers,
        )
        assert second_import.status_code == 200
        assert seen_paths == [
            "/api/v4/users/37709812",
            "/uploads/-/system/user/avatar/37709812/avatar.png",
        ]


def test_gitlab_member_matching_handles_handles_names_and_rejects_ambiguity() -> None:
    """Verify project-member matcher handles local-part handles and rejects duplicate names."""
    members = [
        {"id": 26014523, "username": "calvin_gsfcorp", "name": "Calvin Ong"},
        {"id": 37709812, "username": "ChunKitWong", "name": "Chun Kit Wong"},
    ]

    by_handle = GitLabClient._match_member_user(
        members,
        emails=["calvin@gsfcorp.com"],
        candidate_names=["Unknown Alias"],
    )
    assert by_handle is not None and by_handle["id"] == 26014523

    by_reversed_name = GitLabClient._match_member_user(
        members,
        emails=["other@example.com"],
        candidate_names=["WongChunKit"],
    )
    assert by_reversed_name is not None and by_reversed_name["id"] == 37709812

    ambiguous = GitLabClient._match_member_user(
        [
            {"id": 1, "username": "calvin_a", "name": "Calvin Ong"},
            {"id": 2, "username": "calvin_b", "name": "Calvin Ong"},
        ],
        emails=["unknown@example.com"],
        candidate_names=["Calvin Ong"],
    )
    assert ambiguous is None
