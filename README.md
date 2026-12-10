<div align="center">

# Developer Activity Dashboard

**GitLab commit analytics dashboard with an async FastAPI backend, standalone sync worker, and React + TypeScript UI.**

[![Python 3.13+](https://img.shields.io/badge/python-3.13%2B-3776AB?logo=python&logoColor=white)](backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](frontend/tsconfig.json)
[![uv](https://img.shields.io/badge/managed%20with-uv-DE5FE9)](https://docs.astral.sh/uv/)
[![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**English** | [简体中文](docs/readme/README_CN.md) | [繁體中文](docs/readme/README_TW.md) | [日本語](docs/readme/README_JA.md) | [한국어](docs/readme/README_KO.md) | [Bahasa Melayu](docs/readme/README_MY.md)

[Preview](#preview) · [Features](#features) · [Architecture](#architecture) · [Quick Start](#quick-start-docker-compose) · [Local Development](#local-development) · [Configuration](#configuration) · [Documentation](#documentation)

<br />

<img src="docs/media/dashboard-showcase.gif" alt="Animated walkthrough of Developer Activity Dashboard showcasing light and dark modes, repository breakdown, activity trends, GitLab groups, developer profiles, and commit details" width="100%" />

</div>

---

Developer Activity Dashboard ingests commit history and line-change statistics from GitLab repositories into a local SQLite or PostgreSQL database, maps Git author emails to developer profiles, and exposes interactive reporting views and CSV exports.

## Preview

|                                                               Executive Dashboard (Light · By developer)                                                                |                                                               Dark Mode & Repository Breakdown (By repository)                                                               |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Dashboard overview showing KPI cards, Lines changed stacked bar chart, and Developer contribution with photo and initials avatars](docs/media/dashboard-overview.png) | ![Dashboard in dark mode showing the vertical-flow 3-column Repository breakdown with active developer avatar stacks and Lines changed chart](docs/media/dashboard-dark.png) |
|                                           *Track code volume, additions/deletions, and ranked developer output side by side.*                                           |                      *Toggle to **By repository** (persisted per page) for a searchable 3-column repository breakdown and per-developer stacked chart.*                      |

|                                       Daily, Weekday & Hourly Trends                                       |                                                   GitLab Groups & Project Comparison                                                   |
| :--------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------: |
| ![Daily, Weekday, and Hour code activity stacked charts in local timezone](docs/media/activity-trends.png) | ![Projects page showing Active product groups with avatar stacks and expanded Project comparison tree](docs/media/projects-groups.png) |
|   *Zero-filled timelines automatically roll up from **Daily** to **Monthly** for ranges over 2 months.*    |                    *Explore nested GitLab groups, active repo counts, avatar stacks, and collapsible group trees.*                     |

|                                                   Individual Project Analytics                                                    |                                                              Developers Overview                                                               |
| :-------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Individual project page showing Core API KPIs, Daily activity chart, and Developer contribution](docs/media/project-detail.png) | ![Developers overview showing photo and initials avatar summary cards and stacked Developer contributions](docs/media/developers-overview.png) |
|                *Drill into any repository for daily/monthly, weekday, and hourly trends plus ranked contributors.*                |                           *Compare engineering output across custom photo avatars and automatic initials fallbacks.*                           |

|                                                     Individual Developer Profile                                                     |                                                      Commit Explorer & Detail Modal                                                       |
| :----------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------: |
| ![Individual developer profile with Daily activity chart and searchable paged Project distribution](docs/media/developer-detail.png) | ![Commit explorer with Commit detail modal showing line counts, SHA copy, branch tags, and clickable links](docs/media/commits-modal.png) |
|                    *Inspect per-engineer output, searchable **Project distribution**, and working-hour rhythms.*                     |                       *Search, sort, and inspect full commit metadata, branch tags, and export formula-safe CSVs.*                        |

## Features

- **Activity analytics**: KPI summary cards (lines changed, added, removed, commits), **Lines changed** stacked charts with collapsible legends, persisted **By developer** / **By repository** stacking toggles on Dashboard and Project Group pages, zero-filled **Daily** timelines that auto-switch to **Monthly** for ranges over 2 months, **Weekday** and local-**Hour** activity charts across Dashboard, Project Group, Project, and Developer detail views, and ranked contribution breakdowns with search, pagination, and active developer avatar stacks.
- **GitLab group & subgroup hierarchy**: Discover and bulk-track GitLab groups and nested subgroups (with optional archived and pending-deletion exclusions), browse product group cards and dedicated group detail pages (with full Dashboard chart parity and searchable, sortable member repository tables), and automatically refresh project paths and group assignments when repositories move across namespaces.
- **Persistent global filters & browser timezone**: Monday-start calendar date range picker (11 presets including `Last 7 days`, `Last 30 days`, `This week`, `This month`, `This year`, `Last year`), multi-select Developer and namespace-grouped Project filters, and automatic browser timezone detection (`?tz=<IANA>`) with server `REPORTING_TIMEZONE` fallback.
- **Commit explorer, notifications & CSV export**: Server-side searchable, sortable, and paginated commit log, a topbar **Sync & Activity** popover for recent commits and live sync health, an interactive commit detail modal (clickable project and developer links, inline admin author mapping, SHA copy, branch tags, parent count, GitLab deep link), and formula-safe full-dataset CSV export.
- **Standalone GitLab sync worker**: Scheduled polling and on-demand/backfill sync jobs via GitLab REST API v4, multi-branch ingestion, commit stat fallback, automatic group/project metadata reconciliation, per-host rate limiting with backoff, and automatic secret redaction in logs and error records.
- **Developer management, avatars & identity mapping**: Admin UI and API to create, edit, deactivate, and delete developers, choose from 16 color-blind-friendly chart colors (Okabe-Ito & Paul Tol), upload or remove custom avatar images (ideal `192 × 192` px, max `200 KB`, automatic initials fallback) or import avatars directly from GitLab, map multiple Git author emails with historical commit remapping, and triage unmapped Git authors.
- **Administration & security**: Role-based access (`admin` and `viewer`) using Argon2id password hashing and HS256 JWT auth, Fernet-encrypted write-only GitLab access tokens, user management UI with **Last login** tracking and CLI, and light/dark/system theme support.
- **Dual-database portability**: Runs on SQLite (`aiosqlite`, WAL mode) by default or PostgreSQL (`asyncpg`) using one SQLAlchemy async codebase and one Alembic migration history.

## Architecture

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["Frontend<br/>React + Vite / Nginx"]
    Frontend -- "/api/v1" --> API["Backend API<br/>FastAPI + Uvicorn"]
    API --> DB[("SQLite / PostgreSQL")]
    Worker["Sync Worker<br/>asyncio polling loop"] --> DB
    Worker -- "REST API v4" --> GitLab["GitLab"]
```

| Layer           | Technologies                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Frontend**    | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Radix UI / shadcn/ui, Recharts, TanStack Query v5, React Router v7 (`pnpm`) |
| **Backend API** | Python 3.14 (`>=3.13`), FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2 (async), Alembic, Scalar OpenAPI (`uv`)                    |
| **Sync Worker** | Standalone `asyncio` worker (`app.worker_main`), `httpx`, GitLab REST API v4                                                   |
| **Database**    | SQLite (`aiosqlite`, default) or PostgreSQL 17 (`asyncpg`)                                                                     |
| **Security**    | Argon2id (`pwdlib`), HS256 JWT (`pyjwt`), Fernet token encryption (`cryptography`)                                             |
| **Deployment**  | Docker Compose (`nginx:1.27-alpine` reverse proxy + Python 3.14 slim runtime)                                                  |

## Quick Start (Docker Compose)

### Prerequisites

- Docker and Docker Compose

### 1. Configure environment variables

Copy the root template and generate the required secrets:

```sh
cp .env.example .env
```

Generate keys for `JWT_SECRET_KEY` and `CREDENTIAL_ENCRYPTION_KEY`, and set `SEED_ADMIN_PASSWORD` in `.env` (uses Python standard library only, or run inside Docker with `docker compose run --rm --no-deps api python -c ...`):

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> [!IMPORTANT]
> Keep `CREDENTIAL_ENCRYPTION_KEY` backed up and unchanged. It encrypts stored GitLab personal access tokens; rotating or losing it makes existing saved tokens unreadable. In `APP_ENV=production`, the backend refuses to start with an empty, placeholder, or short (`< 32` chars) `JWT_SECRET_KEY`, and refuses to encrypt or decrypt credentials if `CREDENTIAL_ENCRYPTION_KEY` is empty.

### 2. Build and start the stack

```sh
docker compose up -d --build
```

### 3. Seed the initial admin account

Create the admin account from `SEED_ADMIN_*` in `.env`:

```sh
docker compose run --rm api python -m app.db.seed --admin-only
```

> [!TIP]
> Omit `--admin-only` to also load demo developers, projects, and a 32-day window of weekday sample commits for exploring the UI before connecting GitLab.

### 4. Open the application

- **Dashboard**: <http://localhost:8080>
- **Scalar API Reference** (host only): <http://localhost:8000/scalar>
- **Swagger UI** (host only): <http://localhost:8000/docs>

| Service    | Purpose                                                      | Host Port                        |
| ---------- | ------------------------------------------------------------ | -------------------------------- |
| `frontend` | Nginx serves the React bundle and proxies `/api` to `api`    | `FRONTEND_PORT` (`8080`)         |
| `api`      | Runs `alembic upgrade head`, then serves FastAPI             | `127.0.0.1:${API_PORT}` (`8000`) |
| `worker`   | Runs the GitLab sync worker after `api` passes health checks | —                                |
| `postgres` | Optional PostgreSQL 17 service (`--profile postgres`)        | —                                |

### Optional: Use PostgreSQL in Docker

By default, `api` and `worker` share a SQLite database in the `backend_data` volume. To use PostgreSQL instead:

1. In `.env`, uncomment the PostgreSQL `DATABASE_URL`:

   ```dotenv
   DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
   ```

2. Start the stack with the `postgres` profile:

   ```sh
   docker compose --profile postgres up -d --build
   ```

## Local Development

### Prerequisites

- **Python 3.14** (see `backend/.python-version`; `pyproject.toml` supports `>=3.13`) and [uv](https://docs.astral.sh/uv/)
- **Node.js 22+** (or 20+) and [pnpm](https://pnpm.io/)

### Option A: All-in-one script (Windows PowerShell)

1. Prepare the backend environment and seed data once:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m app.db.seed
   cd ..
   ```

2. Start the backend API, GitLab sync worker, and Vite dev server together:

   ```powershell
   .\start_all.ps1
   ```

   Useful flags: `-Install` (run `uv sync` and `pnpm install`), `-Migrate` (run `alembic upgrade head`), `-NoReload`, `-Open`, `-BackendHost`, `-BackendPort`, `-FrontendHost`, `-FrontendPort`. Press `Ctrl+C` to cleanly stop all three process trees.

### Option B: Run each service manually

**Backend API & Sync Worker** (two terminals, from `backend/`):

```sh
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed

# Terminal 1 — API server (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# Terminal 2 — GitLab sync worker
uv run python -m app.worker_main
```

**Frontend** (third terminal, from `frontend/`):

```sh
cd frontend
pnpm install
pnpm dev
```

Open <http://localhost:5173>. The Vite dev server proxies `/api/*` requests to `http://127.0.0.1:8000`.

> [!NOTE]
> The default seeded development credentials from `backend/.env.example` are username `acmeadmin` (`admin@acme.com`) and password `changeme123`. Manage additional accounts or reset passwords at any time with `uv run python -m app.cli --help` inside `backend/`.

## Configuration

- **Docker Compose**: Root [`.env.example`](.env.example) (copied to `.env`).
- **Local backend**: [`backend/.env.example`](backend/.env.example) (copied to `backend/.env`), which lists all 29 backend settings and defaults.
- **Frontend**: [`frontend/.env.example`](frontend/.env.example) (`VITE_API_BASE_URL`, defaults to `/api/v1`).

| Variable                     | Default                             | Description                                                                                      |
| ---------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `APP_ENV`                    | `development`                       | `development`, `test`, or `production` (Docker defaults to `production`)                         |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | Async SQLAlchemy URL (`sqlite+aiosqlite://` or `postgresql+asyncpg://`)                          |
| `JWT_SECRET_KEY`             | *(dev placeholder)*                 | Signing secret for HS256 JWTs — **required in production** (`>= 32` chars, non-placeholder)      |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | Fernet key for GitLab tokens — **required in production**                                        |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | Default IANA timezone used when syncing `report_date` and as fallback when no `?tz=` is provided |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | Exclude commits with `parent_count > 1` from reports                                             |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | `exclude` or `include_unknown` for commits without a mapped developer                            |
| `MAX_REPORT_DAYS`            | `366`                               | Maximum allowed reporting window length in days                                                  |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | Interval between scheduled sync runs per active project                                          |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | Initial lookback window on a project's first sync                                                |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | Sync commits across all repository branches instead of default branch only                       |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | Fetch and record branch names per commit                                                         |
| `VITE_API_BASE_URL`          | `/api/v1`                           | Frontend API base path (build arg in Docker, env var in Vite)                                    |

## Testing & Code Quality

### Backend (`backend/`)

```sh
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

To run the backend test suite against PostgreSQL as well as SQLite, set `TEST_POSTGRES_URL` to a reachable `postgresql+asyncpg://...` database before running `uv run pytest`.

### Frontend (`frontend/`)

```sh
cd frontend
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Project Structure

```text
developer-activity-dashboard/
├── backend/                  # FastAPI API, domain services, Alembic migrations, sync worker
│   ├── alembic/              # Database migration history
│   ├── app/
│   │   ├── api/v1/           # Versioned REST endpoints (/api/v1)
│   │   ├── core/             # Config, JWT auth, Fernet encryption, redacting logs
│   │   ├── db/               # Async engine/session, ORM registry, seed script
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, projects, sync
│   │   ├── cli.py            # Admin CLI for user management
│   │   ├── main.py           # FastAPI app entry point
│   │   └── worker_main.py    # Standalone GitLab sync worker loop
│   ├── docs/                 # Backend architecture, schema, endpoint docs, and HTML handbooks
│   └── tests/                # Pytest async integration & migration tests
├── frontend/                 # React + TypeScript + Vite SPA
│   ├── src/
│   │   ├── components/       # Charts, filters, layout, projects, reports, Radix/shadcn UI primitives
│   │   ├── context/          # Auth, global filter state, and theme contexts
│   │   ├── hooks/            # TanStack Query and persisted UI preference hooks
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users
│   │   ├── types/            # Shared TypeScript API response and request contracts
│   │   └── lib/              # API client, date presets, group/contributor helpers, formatting utilities
│   ├── docs/                 # Frontend architecture documentation
│   └── tests/                # Vitest + Testing Library suite
├── docs/
│   ├── media/                # Desktop preview PNGs, showcase GIF, sample avatars, and generator script
│   └── readme/               # Translated READMEs (README_CN.md, README_TW.md, README_JA.md, README_KO.md, README_MY.md)
├── docker-compose.yml        # Full-stack container orchestration
├── start_all.ps1             # Windows all-in-one local dev launcher
└── .env.example              # Docker Compose environment template
```

## Documentation

- **Subproject guides**: [`backend/README.md`](backend/README.md) · [`frontend/README.md`](frontend/README.md)
- **Backend internals**: [`how-backend-works.md`](backend/docs/how-backend-works.md) · [`how-sync-worker-works.md`](backend/docs/how-sync-worker-works.md) · [`database.md`](backend/docs/database.md) · [`endpoints.md`](backend/docs/endpoints.md)
- **Visual HTML handbooks**: [`backend/docs/show-me-html/`](backend/docs/show-me-html/) (backend architecture, sync worker, database schema, API endpoints) · [`frontend/docs/show-me-html/how-frontend-works.html`](frontend/docs/show-me-html/how-frontend-works.html) (frontend architecture)
- **Frontend internals**: [`how-frontend-works.md`](frontend/docs/how-frontend-works.md)
- **Preview media assets**: [`docs/media/README.md`](docs/media/README.md) (reproducible guide to regenerate all screenshots and the showcase GIF)
- **Interactive API docs** (when API is running): `/scalar` (Scalar) and `/docs` (Swagger UI)
