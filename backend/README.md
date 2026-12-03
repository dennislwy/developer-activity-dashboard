# Developer Activity Dashboard — Backend

Async FastAPI REST API and standalone GitLab sync worker supporting both **SQLite (`aiosqlite`)** and **PostgreSQL (`asyncpg`)** through one SQLAlchemy codebase and one Alembic migration history.

## Requirements

- Python `3.14` (see `.python-version`)
- [uv](https://docs.astral.sh/uv/) package manager
- Optional: Docker & Docker Compose (for PostgreSQL or containerized deployment)

## Quick Start (SQLite Default)

```powershell
cd backend
Copy-Item .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed
```

`app.db.seed` creates the admin user from the `SEED_ADMIN_*` settings and adds demo developers, projects and commits. For production, use `uv run python -m app.db.seed --admin-only` to create only the admin user.

## Managing User Accounts via CLI

Use `app.cli` to create admin/viewer accounts, list users, reset passwords, or toggle roles/status:

```powershell
# List all accounts
uv run python -m app.cli list-users

# Create an admin user (prompts securely for password when --password is omitted)
uv run python -m app.cli create-user --email alice@acme.com --username alice --display-name "Alice Tan" --role admin

# Reset password, change role, or disable an account
uv run python -m app.cli set-password alice
uv run python -m app.cli set-role alice --role viewer
uv run python -m app.cli set-active alice --inactive
```

Start the API server:

```powershell
uv run uvicorn app.main:app --reload --port 8000
```

Start the GitLab sync worker in a separate terminal:

```powershell
uv run python -m app.worker_main
```

Interactive API documentation is available at:

- Scalar API Reference: `http://localhost:8000/scalar`
- Swagger UI: `http://localhost:8000/docs`

See [docs/endpoints.md](docs/endpoints.md) for the full endpoint reference.

## PostgreSQL Setup

Set `DATABASE_URL` in `.env`:

```dotenv
DATABASE_URL=postgresql+asyncpg://app_user:app_password@localhost:5432/developer_activity
```

Start a local PostgreSQL container using the optional profile of the root `docker-compose.yml` (run from the repository root):

```powershell
docker compose --profile postgres up -d postgres
uv run alembic upgrade head
```

## Running Tests & Quality Checks

Run the full test suite against SQLite (`aiosqlite`):

```powershell
uv run pytest
```

Run the exact same suite against PostgreSQL (`asyncpg`) as well:

```powershell
$env:TEST_POSTGRES_URL="postgresql+asyncpg://app_user:app_password@localhost:5432/developer_activity"
uv run pytest
```

Run linting, formatting checks, and static type checks:

```powershell
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```
