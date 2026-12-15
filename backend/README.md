# Developer Activity Dashboard — Backend

Async FastAPI REST API and standalone GitLab sync worker supporting both **SQLite (`aiosqlite`, WAL mode)** and **PostgreSQL (`asyncpg`)** through one SQLAlchemy 2 codebase and one Alembic migration history (`0001`–`0004`).

## Requirements

- Python `3.14` (pinned in [`.python-version`](.python-version); [`pyproject.toml`](pyproject.toml) supports `>=3.13`)
- [uv](https://docs.astral.sh/uv/) package manager
- Optional: Docker & Docker Compose (for containerized deployment or PostgreSQL)

## Quick Start (SQLite Default)

```powershell
cd backend
Copy-Item .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed
```

*(On Linux/macOS, replace `Copy-Item` with `cp .env.example .env`.)*

- `app.db.seed` creates the initial admin user from `SEED_ADMIN_*` (defaults in `.env.example`: username `acmeadmin`, email `admin@acme.com`, password `changeme123`) plus a demo GitLab connection, 4 demo developers, 4 demo projects, and a 32-day window of weekday sample commits.
- For production, run `uv run python -m app.db.seed --admin-only` to create only the admin account (`SEED_ADMIN_PASSWORD` must be non-empty).

## Running the API & Sync Worker

### Using Windows helper scripts (from repository root)

```powershell
# Terminal 1 — FastAPI API server (supports -BindHost, -Port, -NoReload, -Migrate)
.\backend\start-backend.ps1

# Terminal 2 — Standalone GitLab sync worker (supports -Migrate)
.\backend\start-sync-worker.ps1
```

### Manual commands (from `backend/`)

```powershell
# Terminal 1 — API server (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# Terminal 2 — Standalone GitLab sync worker
uv run python -m app.worker_main
```

*(Passing `--reload-dir app` prevents WatchFiles from restarting Uvicorn on SQLite WAL writes under `backend/data/`.)*

Interactive API docs and health check when the server is running:

- **Health check**: `GET http://localhost:8000/api/v1/healthz`
- **Scalar API Reference**: `http://localhost:8000/scalar` or proxied `/api/scalar` (controlled by `ENABLE_API_DOCS`)
- **Swagger UI**: `http://localhost:8000/docs` or proxied `/api/docs` (controlled by `ENABLE_API_DOCS`)

## Managing User Accounts via CLI

Use `app.cli` (from `backend/`) to list users, create admin/viewer accounts, reset passwords, or update roles and active status (`identifier` accepts either email or username):

```powershell
# List accounts (add --active-only to hide disabled accounts)
uv run python -m app.cli list-users

# Create an admin or viewer user (prompts securely when --password is omitted)
uv run python -m app.cli create-user --email alice@acme.com --username alice --display-name "Alice Tan" --role admin

# Reset password, change role, or toggle active status
uv run python -m app.cli set-password alice
uv run python -m app.cli set-role alice --role viewer
uv run python -m app.cli set-active alice --inactive
```

*(User deletion is available via `DELETE /api/v1/users/{user_id}` with self-deletion and last-active-admin guards.)*

## Configuration & Production Security

All 29 settings and their defaults are documented in [`.env.example`](.env.example) and validated by [`app/core/config.py`](app/core/config.py). Key runtime rules:

- **`JWT_SECRET_KEY`**: In `APP_ENV=production`, startup (`create_app`) and token signing/verification reject empty values, the default dev placeholder, or secrets shorter than 32 characters.
- **`CREDENTIAL_ENCRYPTION_KEY`**: Fernet key used to encrypt stored GitLab personal access tokens. In `APP_ENV=production`, `CredentialCipher` refuses to encrypt or decrypt if this key is empty. Keep it backed up and unchanged.
- **`REPORTING_TIMEZONE`**: Default IANA timezone (`Asia/Kuala_Lumpur`) used for `report_date` on sync and as fallback when reporting requests omit `?tz=<IANA>`.
- **Commit policy**: `EXCLUDE_MERGE_COMMITS=true`, `UNKNOWN_AUTHOR_POLICY=exclude`, and `MAX_REPORT_DAYS=366`.

## PostgreSQL Setup

### Option A: Inside Docker Compose (`--profile postgres`)

In the root [`docker-compose.yml`](../docker-compose.yml), the `postgres` service (`postgres:17-alpine`) stays on the internal Docker network (`postgres:5432`) and does not publish port `5432` to the host. Set `DATABASE_URL` in the root `.env` to:

```dotenv
DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
```

Then start the stack from the repository root (`api` automatically runs `alembic upgrade head` on startup):

```sh
docker compose --profile postgres up -d --build
```

### Option B: Local Host PostgreSQL

Point `DATABASE_URL` in `backend/.env` to a reachable PostgreSQL instance on your host, then run migrations from `backend/`:

```powershell
cd backend
uv run alembic upgrade head
```

## Running Tests & Quality Checks

Run from `backend/`:

```powershell
# Full async integration & migration test suite against SQLite (aiosqlite)
uv run pytest

# Linting, formatting, and strict static type checks
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

To run the exact same suite against PostgreSQL as well, set `TEST_POSTGRES_URL` to a **dedicated disposable test database** (the test fixture runs `Base.metadata.drop_all` before and after every test):

```powershell
$env:TEST_POSTGRES_URL="postgresql+asyncpg://app_user:app_password@localhost:5432/developer_activity_test"
uv run pytest
```

## Project Structure

```text
backend/
├── alembic/                  # 4 portable migrations (0001_initial_schema .. 0004_user_last_login_at)
├── app/
│   ├── api/v1/               # 9 FastAPI routers mounted under /api/v1
│   ├── core/                 # Settings, Argon2id/JWT/Fernet security, redacting logs, error handling
│   ├── db/                   # Async engine/session (SQLite WAL + Postgres), ORM registry, seed script
│   ├── domains/              # analytics, auth, commits, developers, integrations, projects, sync
│   ├── cli.py                # Admin CLI for user management
│   ├── main.py               # FastAPI app factory & startup guards
│   └── worker_main.py        # Standalone GitLab sync worker loop
├── docs/                     # Architecture, sync worker, database, endpoint docs + show-me-html/
├── tests/                    # Pytest async integration & migration tests
├── Dockerfile                # Multi-stage uv + python:3.14-slim-bookworm image
├── start-backend.ps1         # Windows API launcher
└── start-sync-worker.ps1     # Windows sync worker launcher
```

## Documentation

- **Markdown guides**: [`docs/how-backend-works.md`](docs/how-backend-works.md) · [`docs/how-sync-worker-works.md`](docs/how-sync-worker-works.md) · [`docs/database.md`](docs/database.md) · [`docs/endpoints.md`](docs/endpoints.md)
- **Visual HTML handbooks**: [`docs/show-me-html/how-backend-works.html`](docs/show-me-html/how-backend-works.html) · [`docs/show-me-html/how-sync-worker-works.html`](docs/show-me-html/how-sync-worker-works.html) · [`docs/show-me-html/database.html`](docs/show-me-html/database.html) · [`docs/show-me-html/endpoints.html`](docs/show-me-html/endpoints.html)
