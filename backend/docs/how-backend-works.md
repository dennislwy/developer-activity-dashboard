# How the Backend Works

**Last Updated: 2026-12-30 17:30:00**

This document explains the architecture, request flow, security model, dual-database persistence layer, and reporting engine of the Developer Activity Dashboard backend.

For detailed REST routes see [endpoints.md](endpoints.md). For background GitLab ingestion see [how-sync-worker-works.md](how-sync-worker-works.md).

---

## 1. High-Level Architecture

The backend is an async Python (`3.14`) application managed with `uv`. It runs as two processes that share one codebase, one set of domain services, and one database:

- **API server (`app/main.py`)** — Serves REST endpoints under `/api/v1`, Scalar UI at `/scalar` and `/api/scalar`, and Swagger UI at `/docs` and `/api/docs`. Report and commit queries read only from the local database and never call GitLab during page loads.
- **Sync worker (`app/worker_main.py`)** — Polls for scheduled and manually queued sync runs and ingests commits from GitLab into the database.

```mermaid
flowchart TD
    UI["React Dashboard / API Client"]
    API["FastAPI API (app/main.py)"]
    WORKER["Sync Worker (app/worker_main.py)"]
    DOM["Domain Services & Repositories (app/domains/*)"]
    DB[("SQLite (aiosqlite) or PostgreSQL (asyncpg)")]
    GL["GitLab REST API v4"]

    UI -->|"HTTP + Bearer JWT"| API
    API --> DOM
    WORKER --> DOM
    DOM -->|"Async SQLAlchemy"| DB
    API -.->|"Admin test / discovery only"| GL
    WORKER -->|"Paginated commits, stats & refs"| GL
```

---

## 2. Codebase Structure and Layering

Each layer has one clear responsibility:

| Directory            | Responsibility                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/main.py`        | FastAPI app factory (`create_app`), async lifespan engine disposal, CORS middleware, exception handlers, and Scalar docs route                                                              |
| `app/worker_main.py` | Standalone background worker loop and graceful signal handling                                                                                                                              |
| `app/api/`           | Versioned FastAPI routers (`app/api/v1/*.py`), router aggregation (`router.py`), and shared request dependencies (`deps.py`)                                                                |
| `app/core/`          | Typed settings (`config.py`), password hashing/JWT/Fernet cipher (`security.py`), auth guards (`auth.py`), structured errors (`exceptions.py`), secret-redacting logging (`logging.py`), and build version resolution (`version.py`) |
| `app/db/`            | Declarative base, portable types & upsert helper (`base.py`), engine/session factories (`session.py`), ORM model registry (`models.py`), and idempotent dev seed (`seed.py`)                |
| `app/domains/`       | Feature modules (`auth`, `integrations`, `developers`, `projects`, `commits`, `analytics`, `sync`, `logs`), each encapsulating its own ORM models, Pydantic schemas, repositories, and services     |
| `alembic/`           | Async Alembic environment (`env.py`) and portable schema migrations (`versions/0001_initial_schema.py` through `0008_system_logs.py`)                                                              |

API request/response Pydantic schemas stay strictly separated from SQLAlchemy ORM models. Route handlers stay thin and delegate business rules to domain services.

---

## 3. Request Lifecycle

1. **Application startup (`create_app`):**
   - Loads typed `Settings` from environment variables and `backend/.env` via `pydantic-settings`.
   - Creates one `AsyncEngine` and `async_sessionmaker` attached to `app.state`.
   - Configures CORS (`CORS_ORIGINS`), registers domain/validation JSON exception handlers, mounts `/api/v1`, and registers OpenAPI/Swagger (`/openapi.json`, `/api/openapi.json`, `/docs`, `/api/docs`) plus Scalar UI (`/scalar`, `/api/scalar`) when `ENABLE_API_DOCS=true`.
2. **Per-request dependency injection (`app/api/deps.py`):**
   - `DbSession` yields an isolated `AsyncSession` scoped to the request.
   - `CurrentUser` enforces active status and blocks requests with HTTP `403` (`password_change_required`) whenever `user.must_change_password` is `true` (while `AuthenticatedUser` allows `/api/v1/me`, `/api/v1/me/password`, and `/api/v1/auth/logout`).
   - `CurrentAdmin` enforces `user.role == "admin"` (returning HTTP `403` for non-admin users).
   - `ReportScopeDep` parses and validates shared date, developer, and project filters once before any analytics or commit query runs.
3. **Structured error handling (`app/core/exceptions.py`):**
   - Domain exceptions (`NotFoundError`, `ConflictError`, `UnauthorizedError`, `ForbiddenError`, `ValidationAppError`, `UpstreamError`) and FastAPI `RequestValidationError` all serialize to one JSON envelope:
     ```json
     {
       "error": {
         "code": "validation_error",
         "message": "Human-readable description",
         "details": {}
       }
     }
     ```

---

## 4. Security and Secret Management

### Authentication and Authorization

- Passwords use **Argon2id** via `pwdlib`. All newly created or updated passwords must be **8–16 characters** containing at least one letter and one digit (symbols allowed, no spaces). When an administrator or CLI resets another user's password, `must_change_password` is set to `true`, blocking data/admin API endpoints (`403 password_change_required`) until the user completes `POST /api/v1/me/password` (verifying `current_password`, returning HTTP `422` on mismatch without invalidating the session).
- Sessions use signed **HS256 JWT** access tokens (`pyjwt`) carrying `sub` (user UUID), `role` (`admin` or `viewer`), `iat`, and `exp`.
- In `APP_ENV=production`, `create_app`, `create_access_token`, and `decode_access_token` enforce a non-placeholder `JWT_SECRET_KEY` with at least 32 characters (`DEFAULT_JWT_SECRET_KEY` is rejected).
- Standard login tokens expire after `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` (default: 480 minutes / 8 hours); `remember_me=true` extends token lifetime to 7 days.
- All auth logic is isolated behind `app/core/auth.py` and `app/domains/auth/` so local login can later be swapped for an external SSO/OIDC provider without modifying reporting or sync domains.

### Integration Credential Protection

- GitLab access tokens are **write-only**. They are encrypted before database storage using Fernet symmetric encryption (`CredentialCipher` in `app/core/security.py`).
- `CREDENTIAL_ENCRYPTION_KEY` is supplied via environment variable (required when `APP_ENV=production`; in development/test, a deterministic key is derived from `JWT_SECRET_KEY` if unset).
- Read responses never expose raw or encrypted tokens. Updating a connection with a blank or omitted `access_token` preserves the stored credential.
- `SecretRedactingFilter` and `redact_secrets()` mask `PRIVATE-TOKEN`, `Authorization: Bearer`, and `glpat-*` patterns in logs and stored sync error messages.

---

## 5. Dual-Database Portability (SQLite and PostgreSQL)

Both **SQLite (`sqlite+aiosqlite://...`)** and **PostgreSQL (`postgresql+asyncpg://...`)** run from the same ORM models, repositories, and Alembic migrations. The active backend is chosen solely by `DATABASE_URL`.

| Portability Concern                 | Implementation                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UUID keys**                       | Portable SQLAlchemy `Uuid(as_uuid=True)`                                                                                                                                                                                                                                                                                                                              |
| **UTC timestamps**                  | Custom `UTCDateTime` `TypeDecorator` (`app/db/base.py`) normalises writes to UTC and re-attaches `timezone.utc` when reading naive timestamps from SQLite                                                                                                                                                                                                             |
| **SQLite durability & concurrency** | Engine `connect_args={"timeout": 30}` and `connect` listener enable `PRAGMA foreign_keys=ON`, `PRAGMA busy_timeout=30000`, `PRAGMA journal_mode=WAL`, and `PRAGMA synchronous=NORMAL` for file-backed SQLite databases; parent directories are created with `pathlib.Path`, and worker sync routines complete all GitLab HTTP calls before opening write transactions |
| **PostgreSQL pooling**              | Enables `pool_pre_ping=True` on `asyncpg` engines                                                                                                                                                                                                                                                                                                                     |
| **Alembic migrations**              | Explicit constraint `NAMING_CONVENTION` on `Base.metadata` and `render_as_batch=True` in `alembic/env.py` when targeting SQLite                                                                                                                                                                                                                                       |
| **Idempotent upserts**              | `dialect_upsert(dialect_name, table)` selects SQLite or PostgreSQL `INSERT ... ON CONFLICT DO UPDATE`                                                                                                                                                                                                                                                                 |
| **Atomic job claiming**             | Conditional `UPDATE sync_runs ... WHERE id = :id AND status = 'queued'` checking `rowcount == 1` (avoids PostgreSQL-only `FOR UPDATE SKIP LOCKED`)                                                                                                                                                                                                                    |
| **Daily report grouping**           | Stores local calendar `report_date` (`DATE`) at commit ingest time so `GROUP BY report_date` uses identical SQL on both databases                                                                                                                                                                                                                                     |

---

## 6. Data Model and Delete Rules

The schema contains 13 tables registered in `app/db/models.py` (see [database.md](database.md) for full column and index details):

```mermaid
erDiagram
    users {
        uuid id PK
        text email UK
        text username UK
        text role
        timestamptz last_login_at
    }
    file_exclusion_config {
        text id PK
        text patterns_json
        bool exclude_gitlab_generated
    }
    integration_connections {
        uuid id PK
        text provider
        text base_url
        text encrypted_credential
        text status
    }
    gitlab_groups {
        uuid id PK
        uuid connection_id FK
        bigint gitlab_group_id
        text full_path
        text file_exclusion_mode
    }
    projects {
        uuid id PK
        uuid connection_id FK
        bigint gitlab_group_id
        bigint gitlab_project_id
        text name
        text repository_path
        text file_exclusion_mode
        text color
    }
    developers {
        uuid id PK
        text display_name
        text role
        text color
    }
    developer_identities {
        uuid id PK
        uuid developer_id FK
        text email_normalized UK
        bigint gitlab_user_id
    }
    commits {
        uuid id PK
        uuid project_id FK
        uuid developer_id FK
        text sha
        timestamptz committed_at
        date report_date
        bigint additions
        bigint deletions
        bigint raw_additions
        bigint raw_deletions
        bool files_indexed
    }
    commit_branches {
        uuid commit_id PK,FK
        text branch_name PK
        timestamptz observed_at
    }
    commit_files {
        uuid commit_id PK,FK
        text file_path PK
        bigint additions
        bigint deletions
        bool is_generated
        bool is_excluded
    }
    project_sync_state {
        uuid project_id PK,FK
        timestamptz last_success_at
        timestamptz watermark_at
    }
    sync_runs {
        uuid id PK
        uuid project_id FK
        text status
        text trigger
    }
    system_logs {
        uuid id PK
        timestamptz created_at
        text level
        text category
        text event
        text source
        uuid actor_user_id FK
    }

    users |o--o{ system_logs : "SET NULL on delete"

    integration_connections ||--o{ projects : "RESTRICT delete"
    integration_connections ||--o{ gitlab_groups : "CASCADE delete"
    projects ||--o{ commits : "CASCADE delete"
    projects ||--|| project_sync_state : "CASCADE delete"
    projects ||--o{ sync_runs : "CASCADE delete"
    developers ||--o{ developer_identities : "CASCADE delete"
    developers |o--o{ commits : "SET NULL on delete"
    commits ||--o{ commit_branches : "CASCADE delete"
    commits ||--o{ commit_files : "CASCADE delete"
```

### Deletion Safety Rules

- **`DELETE /api/v1/developers/{developer_id}`:** Refuses with `409 Conflict` (`developer_has_commits`) when commits are linked unless `?force=true` is passed, which unlinks commits (`developer_id = NULL`) and deletes the developer and its identities.
- **`DELETE /api/v1/projects/{project_id}`:** Deletes the project and cascades to `commits`, `commit_branches`, `project_sync_state`, and `sync_runs`.
- **`DELETE /api/v1/integrations/gitlab/{connection_id}`:** Refuses with `409 Conflict` (`connection_in_use`) while any tracked project references the connection.

---

## 7. Reporting, Filtering, and CSV Export Engine

All reporting endpoints (`/analytics/summary`, `/analytics/breakdown`, `/analytics/daily`), commit listing (`/commits`), and CSV export (`/commits/export.csv`) share one filter parser (`build_report_filter_scope`) and one SQL predicate builder (`build_commit_predicates`) in `app/domains/analytics/filters.py`.

### Core Rules

- **Half-open timezone interval:** Inclusive local dates `from` and `to` in `REPORTING_TIMEZONE` (default: `Asia/Kuala_Lumpur`) convert to UTC `[local_midnight(from), local_midnight(to + 1 day))`, queried as `committed_at >= start_utc AND committed_at < end_utc`.
- **Omitted vs. explicit empty selection:**
  - Omitted `developer_ids` or `project_ids` selects all active records.
  - Explicit empty (`?developer_ids=` or `?project_ids=`) sets `is_explicitly_empty = True` and returns zero totals and empty lists rather than unrestricted data.
- **Qualification policy:**
  - Includes only commits with `stats_complete = True`.
  - Excludes merge commits (`parent_count > 1`) when `EXCLUDE_MERGE_COMMITS=true`.
  - Excludes unmapped authors (`developer_id IS NULL`) when `UNKNOWN_AUTHOR_POLICY=exclude` (or includes them when set to `include_unknown`).
- **Calculations & file exclusions:**
  - `total_lines = additions + deletions` (both columns have non-negative `CHECK` constraints).
  - `commits.additions` and `commits.deletions` store effective (non-excluded) line counts evaluated across **Global → ancestor GitLab group(s)/subgroup(s) → Project** (`inherit`, `extend`, or `override`), while `raw_additions` and `raw_deletions` preserve unfiltered GitLab totals. Editing global, group, or project rules recalculates indexed commits locally from `commit_files` without calling GitLab.
  - `contribution_percent = round(100.0 * developer_total_lines / overall_total_lines, 4)` (returns `0.0` when `overall_total_lines == 0`).
  - All totals, breakdowns, and daily charts aggregate via SQL `GROUP BY` without loading raw commit rows into Python.
  - `/analytics/daily` zero-fills every calendar date in `[from, to]` inclusive with weekday labels (`Mon`–`Sun`).
- **Commit search, pagination, and CSV export:**
  - Keyword search (`?q=`) matches title, message, SHA, project name/path, developer name, author name, and branches (via an `EXISTS` subquery on `commit_branches` so multi-branch commits never duplicate paginated rows).
  - Sorting uses `(committed_at DESC, sha ASC)` for deterministic pagination.
  - `/commits/export.csv` exports **all** matching rows beyond page 1 in `REPORTING_TIMEZONE` and prefixes cells starting with `=`, `+`, `-`, `@`, tab, or CR with `'` to prevent spreadsheet formula injection.

---

## 8. Development, Seeding, and Testing

### Idempotent Seeding (`app/db/seed.py`)

Running `uv --directory backend run python -m app.db.seed` creates the default admin user, 4 demo developers, a demo GitLab connection, 4 demo projects, and deterministic sample commits when the `commits` table is empty. Re-running the seed script is safe and produces no duplicates.

For production, `uv --directory backend run python -m app.db.seed --admin-only` creates only the admin user from the `SEED_ADMIN_*` settings and adds no demo data. If the admin user does not exist and `SEED_ADMIN_PASSWORD` is empty, the script stops with `ValueError`, because an admin with an empty password could never sign in.

### Dual-Database Automated Tests (`backend/tests/`)

- `tests/conftest.py` runs every test against an isolated temporary SQLite (`aiosqlite`) database by default.
- When `TEST_POSTGRES_URL` is set (for example using `docker compose --profile postgres up -d postgres` from the repository root), pytest automatically parametrizes the same test suite to run against PostgreSQL (`asyncpg`) as well.
- GitLab integration tests use `httpx.MockTransport` injected via `create_app(gitlab_client_factory=...)`, so no live network calls are required during tests.
- Quality gates: `uv --directory backend run ruff check .`, `uv --directory backend run ruff format --check .`, `uv --directory backend run mypy app`, and `uv --directory backend run pytest -v`.

---

## 9. Related Documentation

- [endpoints.md](endpoints.md) — Complete REST endpoint catalog, query parameters, and error codes.
- [how-sync-worker-works.md](how-sync-worker-works.md) — Sync worker scheduling, watermarks, job claiming, and GitLab ingestion details.
- [../README.md](../README.md) — Local setup, migration, Docker Compose, and test commands.
