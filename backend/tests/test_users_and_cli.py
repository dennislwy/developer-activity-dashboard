"""Integration tests for admin user-management endpoints and app.cli commands."""

import httpx
import pytest

from app.cli import run_cli
from app.core.config import Settings


async def test_users_crud_and_role_guards(
    api_client: httpx.AsyncClient,
    seeded_users: dict[str, dict[str, str]],
) -> None:
    """Admin can list, create, update, and delete users; viewers receive 403."""
    viewer_resp = await api_client.get("/api/v1/users", headers=seeded_users["viewer"])
    assert viewer_resp.status_code == 403

    list_resp = await api_client.get("/api/v1/users", headers=seeded_users["admin"])
    assert list_resp.status_code == 200
    initial_items = list_resp.json()["items"]
    assert len(initial_items) == 2

    admin_item = next(item for item in initial_items if item["username"] == "acmeadmin")

    # Create a new admin account and verify login works immediately.
    create_resp = await api_client.post(
        "/api/v1/users",
        headers=seeded_users["admin"],
        json={
            "email": "Alice@Acme.com",
            "username": "Alice.Tan",
            "display_name": "Alice Tan",
            "role": "admin",
            "password": "StrongPassword123!",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["email"] == "alice@acme.com"
    assert created["username"] == "alice.tan"
    assert created["role"] == "admin"
    assert created["is_active"] is True
    assert created["last_login_at"] is None

    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "alice.tan", "password": "StrongPassword123!"},
    )
    assert login_resp.status_code == 200

    after_first_list = await api_client.get("/api/v1/users", headers=seeded_users["admin"])
    alice_after_first = next(
        u for u in after_first_list.json()["items"] if u["id"] == created["id"]
    )
    first_login_at = alice_after_first["last_login_at"]
    assert first_login_at is not None

    # Duplicate email or username returns 409.
    dup_email = await api_client.post(
        "/api/v1/users",
        headers=seeded_users["admin"],
        json={
            "email": "alice@acme.com",
            "username": "alice2",
            "display_name": "Alice Two",
            "role": "viewer",
            "password": "StrongPassword123!",
        },
    )
    assert dup_email.status_code == 409
    assert dup_email.json()["error"]["code"] == "user_email_exists"

    dup_username = await api_client.post(
        "/api/v1/users",
        headers=seeded_users["admin"],
        json={
            "email": "alice2@acme.com",
            "username": "alice.tan",
            "display_name": "Alice Two",
            "role": "viewer",
            "password": "StrongPassword123!",
        },
    )
    assert dup_username.status_code == 409
    assert dup_username.json()["error"]["code"] == "user_username_exists"

    # Admin cannot demote, disable, or delete themselves.
    self_demote = await api_client.patch(
        f"/api/v1/users/{admin_item['id']}",
        headers=seeded_users["admin"],
        json={"role": "viewer"},
    )
    assert self_demote.status_code == 409
    assert self_demote.json()["error"]["code"] == "cannot_modify_self_access"

    self_delete = await api_client.delete(
        f"/api/v1/users/{admin_item['id']}",
        headers=seeded_users["admin"],
    )
    assert self_delete.status_code == 409
    assert self_delete.json()["error"]["code"] == "cannot_delete_self"

    # Update created user's display name, role, and password.
    patch_resp = await api_client.patch(
        f"/api/v1/users/{created['id']}",
        headers=seeded_users["admin"],
        json={
            "display_name": "Alice T.",
            "role": "viewer",
            "password": "NewPassword456!",
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["display_name"] == "Alice T."
    assert patch_resp.json()["role"] == "viewer"
    assert patch_resp.json()["last_login_at"] == first_login_at

    old_pw = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "alice@acme.com", "password": "StrongPassword123!"},
    )
    assert old_pw.status_code == 401

    after_fail_list = await api_client.get("/api/v1/users", headers=seeded_users["admin"])
    alice_after_fail = next(u for u in after_fail_list.json()["items"] if u["id"] == created["id"])
    assert alice_after_fail["last_login_at"] == first_login_at

    new_pw = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "alice@acme.com", "password": "NewPassword456!"},
    )
    assert new_pw.status_code == 200

    after_login_list = await api_client.get("/api/v1/users", headers=seeded_users["admin"])
    alice_after_login = next(
        u for u in after_login_list.json()["items"] if u["id"] == created["id"]
    )
    assert alice_after_login["last_login_at"] is not None
    assert alice_after_login["last_login_at"] >= first_login_at

    # Delete created user cleanly.
    del_resp = await api_client.delete(
        f"/api/v1/users/{created['id']}",
        headers=seeded_users["admin"],
    )
    assert del_resp.status_code == 204


async def test_cli_user_management_commands(
    api_client: httpx.AsyncClient,
    test_settings: Settings,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """CLI creates admins, lists users, resets passwords, and guards last active admin."""
    code = await run_cli(
        [
            "create-user",
            "--email",
            "cliadmin@acme.com",
            "--username",
            "cliadmin",
            "--display-name",
            "CLI Admin",
            "--role",
            "admin",
            "--password",
            "InitialPass123!",
        ],
        settings=test_settings,
    )
    assert code == 0
    assert "Created admin user 'cliadmin'" in capsys.readouterr().out

    # Cannot disable or demote the sole active admin via CLI.
    fail_disable = await run_cli(["set-active", "cliadmin", "--inactive"], settings=test_settings)
    assert fail_disable == 1
    assert "at least one active administrator" in capsys.readouterr().err.lower()

    fail_demote = await run_cli(
        ["set-role", "cliadmin", "--role", "viewer"],
        settings=test_settings,
    )
    assert fail_demote == 1
    assert "at least one active administrator" in capsys.readouterr().err.lower()

    # Reset password and verify login through the API.
    pw_code = await run_cli(
        ["set-password", "cliadmin@acme.com", "--password", "UpdatedPass789!"],
        settings=test_settings,
    )
    assert pw_code == 0

    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "cliadmin", "password": "UpdatedPass789!"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["role"] == "admin"

    # List users prints the account row cleanly.
    list_code = await run_cli(["list-users"], settings=test_settings)
    assert list_code == 0
    list_output = capsys.readouterr().out
    assert "cliadmin@acme.com" in list_output
    assert "CLI Admin" in list_output
