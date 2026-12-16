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

    # Create a new admin account and verify login works immediately (no forced reset on create).
    create_resp = await api_client.post(
        "/api/v1/users",
        headers=seeded_users["admin"],
        json={
            "email": "Alice@Acme.com",
            "username": "Alice.Tan",
            "display_name": "Alice Tan",
            "role": "admin",
            "password": "StrongPass123",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["email"] == "alice@acme.com"
    assert created["username"] == "alice.tan"
    assert created["role"] == "admin"
    assert created["is_active"] is True
    assert created["must_change_password"] is False
    assert created["last_login_at"] is None

    # Invalid password policy on user creation returns 422.
    bad_pw_create = await api_client.post(
        "/api/v1/users",
        headers=seeded_users["admin"],
        json={
            "email": "badpw@acme.com",
            "username": "badpw",
            "display_name": "Bad Pw",
            "role": "viewer",
            "password": "StrongPassword123!",
        },
    )
    assert bad_pw_create.status_code == 422

    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "alice.tan", "password": "StrongPass123"},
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
            "password": "StrongPass123",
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
            "password": "StrongPass123",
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

    # Admin resetting another user's password marks must_change_password=True.
    patch_resp = await api_client.patch(
        f"/api/v1/users/{created['id']}",
        headers=seeded_users["admin"],
        json={
            "display_name": "Alice T.",
            "role": "viewer",
            "password": "TempPass4567",
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["display_name"] == "Alice T."
    assert patch_resp.json()["role"] == "viewer"
    assert patch_resp.json()["must_change_password"] is True
    assert patch_resp.json()["last_login_at"] == first_login_at

    old_pw = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "alice@acme.com", "password": "StrongPass123"},
    )
    assert old_pw.status_code == 401

    after_fail_list = await api_client.get("/api/v1/users", headers=seeded_users["admin"])
    alice_after_fail = next(u for u in after_fail_list.json()["items"] if u["id"] == created["id"])
    assert alice_after_fail["last_login_at"] == first_login_at

    new_pw = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "alice@acme.com", "password": "TempPass4567"},
    )
    assert new_pw.status_code == 200
    assert new_pw.json()["user"]["must_change_password"] is True
    alice_headers = {"Authorization": f"Bearer {new_pw.json()['access_token']}"}

    # While must_change_password is True, /me and /me/password work, but data routes return 403.
    me_forced = await api_client.get("/api/v1/me", headers=alice_headers)
    assert me_forced.status_code == 200
    assert me_forced.json()["must_change_password"] is True

    blocked_devs = await api_client.get("/api/v1/developers", headers=alice_headers)
    assert blocked_devs.status_code == 403
    assert blocked_devs.json()["error"]["code"] == "password_change_required"

    # Completing self-service password change clears must_change_password and unlocks API access.
    complete_reset = await api_client.post(
        "/api/v1/me/password",
        headers=alice_headers,
        json={"current_password": "TempPass4567", "new_password": "FinalPass890"},
    )
    assert complete_reset.status_code == 200

    me_cleared = await api_client.get("/api/v1/me", headers=alice_headers)
    assert me_cleared.status_code == 200
    assert me_cleared.json()["must_change_password"] is False

    unlocked_devs = await api_client.get("/api/v1/developers", headers=alice_headers)
    assert unlocked_devs.status_code == 200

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
            "InitialPass123",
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

    # Reset password and verify login reports forced password change until user updates it.
    pw_code = await run_cli(
        ["set-password", "cliadmin@acme.com", "--password", "UpdatedPass789"],
        settings=test_settings,
    )
    assert pw_code == 0

    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "cliadmin", "password": "UpdatedPass789"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["role"] == "admin"
    assert login_resp.json()["user"]["must_change_password"] is True

    # List users prints the account row cleanly.
    list_code = await run_cli(["list-users"], settings=test_settings)
    assert list_code == 0
    list_output = capsys.readouterr().out
    assert "cliadmin@acme.com" in list_output
    assert "CLI Admin" in list_output
