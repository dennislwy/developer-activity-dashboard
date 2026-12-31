"""Command-line administrative utility for managing dashboard user accounts.

Usage:
    uv run python -m app.cli list-users
    uv run python -m app.cli create-user --email alice@acme.com --username alice \\
        --display-name "Alice Tan" --role admin
    uv run python -m app.cli set-password alice
    uv run python -m app.cli set-role alice --role admin
    uv run python -m app.cli set-active alice --inactive
"""

import argparse
import asyncio
import getpass
import sys
from collections.abc import Sequence

from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError, NotFoundError
from app.db.session import create_engine_from_url, create_session_factory
from app.domains.auth.repository import UserRepository
from app.domains.auth.schemas import UserCreateRequest, UserUpdateRequest
from app.domains.auth.service import UserAdminService


def _prompt_password() -> str:
    """Read and confirm a password interactively without echoing characters."""
    first = getpass.getpass("Password (8-16 chars, letters & numbers, symbols allowed): ")
    confirm = getpass.getpass("Confirm password: ")
    if first != confirm:
        raise ValueError("Passwords do not match")
    return first


def _build_parser() -> argparse.ArgumentParser:
    """Construct the CLI argument parser for user management subcommands."""
    parser = argparse.ArgumentParser(
        prog="python -m app.cli",
        description="Manage Developer Activity Dashboard user accounts.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    list_cmd = sub.add_parser("list-users", help="List dashboard user accounts.")
    list_cmd.add_argument(
        "--active-only",
        action="store_true",
        help="Show only active user accounts.",
    )

    create_cmd = sub.add_parser("create-user", help="Create a new admin or viewer account.")
    create_cmd.add_argument("--email", required=True, help="Unique email address.")
    create_cmd.add_argument("--username", required=True, help="Unique username.")
    create_cmd.add_argument("--display-name", required=True, help="Full display name.")
    create_cmd.add_argument(
        "--role",
        choices=("admin", "viewer"),
        default="admin",
        help="Account role (default: admin).",
    )
    create_cmd.add_argument(
        "--password",
        default=None,
        help=(
            "Account password (8-16 chars, letters & numbers, symbols allowed). "
            "Omit to enter securely via prompt."
        ),
    )
    create_cmd.add_argument(
        "--inactive",
        action="store_true",
        help="Create the account in a disabled state.",
    )

    pw_cmd = sub.add_parser("set-password", help="Reset a user's password.")
    pw_cmd.add_argument("identifier", help="Target user's email address or username.")
    pw_cmd.add_argument(
        "--password",
        default=None,
        help=(
            "New password (8-16 chars, letters & numbers, symbols allowed). "
            "Omit to enter securely via prompt."
        ),
    )

    role_cmd = sub.add_parser("set-role", help="Change a user's role (admin or viewer).")
    role_cmd.add_argument("identifier", help="Target user's email address or username.")
    role_cmd.add_argument(
        "--role",
        choices=("admin", "viewer"),
        required=True,
        help="New role to assign.",
    )

    active_cmd = sub.add_parser("set-active", help="Enable or disable a user account.")
    active_cmd.add_argument("identifier", help="Target user's email address or username.")
    state_group = active_cmd.add_mutually_exclusive_group(required=True)
    state_group.add_argument("--active", action="store_true", help="Enable the account.")
    state_group.add_argument("--inactive", action="store_true", help="Disable the account.")

    return parser


async def run_cli(argv: Sequence[str] | None = None, *, settings: Settings | None = None) -> int:
    """Execute a CLI subcommand against the configured database.

    Args:
        argv: Optional argument list (defaults to `sys.argv[1:]`).
        settings: Optional Settings override (used by automated tests).

    Returns:
        Process exit code (`0` on success, `1` on domain/validation error).
    """
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    resolved_settings = settings or get_settings()

    engine = create_engine_from_url(resolved_settings.database_url, echo=False)
    session_factory = create_session_factory(engine)
    try:
        async with session_factory() as session:
            service = UserAdminService(session)
            repo = UserRepository(session)

            if args.command == "list-users":
                result = await service.list_users(include_inactive=not args.active_only)
                if not result.items:
                    print("No users found.")
                    return 0
                header = f"{'USERNAME':<20} {'EMAIL':<30} {'ROLE':<8} {'ACTIVE':<7} DISPLAY NAME"
                print(header)
                print("-" * len(header))
                for user in result.items:
                    active_str = "yes" if user.is_active else "no"
                    print(
                        f"{user.username:<20} {user.email:<30} "
                        f"{user.role:<8} {active_str:<7} {user.display_name}"
                    )
                return 0

            if args.command == "create-user":
                password = args.password if args.password is not None else _prompt_password()
                payload = UserCreateRequest(
                    email=args.email,
                    username=args.username,
                    display_name=args.display_name,
                    role=args.role,
                    password=password,
                    is_active=not args.inactive,
                )
                created = await service.create_user(payload)
                print(
                    f"Created {created.role} user '{created.username}' "
                    f"<{created.email}> (id={created.id})."
                )
                return 0

            target = await repo.get_by_email_or_username(args.identifier)
            if target is None:
                raise NotFoundError(
                    f"User '{args.identifier}' was not found",
                    code="user_not_found",
                )

            if args.command == "set-password":
                password = args.password if args.password is not None else _prompt_password()
                updated = await service.update_user(
                    target.id,
                    UserUpdateRequest(password=password),
                )
                print(f"Updated password for '{updated.username}' <{updated.email}>.")
                return 0

            if args.command == "set-role":
                updated = await service.update_user(
                    target.id,
                    UserUpdateRequest(role=args.role),
                )
                print(f"Updated role for '{updated.username}' to '{updated.role}'.")
                return 0

            if args.command == "set-active":
                updated = await service.update_user(
                    target.id,
                    UserUpdateRequest(is_active=bool(args.active)),
                )
                state_word = "active" if updated.is_active else "inactive"
                print(f"Updated '{updated.username}' status to {state_word}.")
                return 0

            return 1
    except (AppError, ValidationError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    finally:
        await engine.dispose()


def main() -> None:
    """CLI entry point for `python -m app.cli`."""
    sys.exit(asyncio.run(run_cli()))


if __name__ == "__main__":
    main()
