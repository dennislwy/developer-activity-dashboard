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

[Preview](#preview) · [Features](#features) · [Architecture](#architecture) · [Quick Start](#quick-start-docker-compose) · [Local Development](#local-development) · [Configuration](#configuration) · [Documentation](#documentation)

**English** | [简体中文](docs/readme/README_CN.md) | [繁體中文](docs/readme/README_TW.md) | [日本語](docs/readme/README_JA.md) | [한국어](docs/readme/README_KO.md) | [Bahasa Melayu](docs/readme/README_MY.md)

<br />

<img src="docs/media/dashboard-showcase.gif" alt="Animated walkthrough of Developer Activity Dashboard showcasing light and dark modes, period-over-period KPI deltas, repository breakdown, daily and weekly activity trends, language breakdown, commit size and code churn insights, GitLab groups, code hotspots with contributor avatar stacks, developer profiles with 12-month activity matrix, commit file exclusions, and global exclusion rules" width="100%" />

</div>

---

Developer Activity Dashboard ingests commit history and line-change statistics from GitLab repositories into a local SQLite or PostgreSQL database, maps Git author emails to developer profiles, and exposes interactive reporting views and CSV exports.

## Preview

|                                                               Executive Dashboard (Light · By developer)                                                                |                                                               Dark Mode & Repository Breakdown (By repository)                                                               |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Dashboard overview showing KPI cards, Lines changed stacked bar chart, and Developer contribution with photo and initials avatars](docs/media/dashboard-overview.png) | ![Dashboard in dark mode showing the vertical-flow 3-column Repository breakdown with active developer avatar stacks and Lines changed chart](docs/media/dashboard-dark.png) |
|                                           *Track code volume, additions/deletions, and ranked developer output side by side.*                                           |                      *Toggle to **By repository** (persisted per page) for a searchable 3-column repository breakdown and per-developer stacked chart.*                      |

|                                            Daily, Weekly, Weekday & Hourly Trends                                            |                                                   GitLab Groups & Project Comparison                                                   |
| :--------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------: |
|      ![Daily, Weekly, Weekday, and Hour code activity stacked charts in local timezone](docs/media/activity-trends.png)      | ![Projects page showing Active product groups with avatar stacks and expanded Project comparison tree](docs/media/projects-groups.png) |
| *Zero-filled timelines add **Code activity (Weekly)** for 14+ day ranges and auto-roll **Daily → Monthly** beyond 2 months.* |                    *Explore nested GitLab groups, active repo counts, avatar stacks, and collapsible group trees.*                     |

|                                                          Language Breakdown, Commit Size & Code Churn                                                          |                                                                 Code Hotspots & Contributor Avatars                                                                 |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Dashboard insights showing Language and file-type breakdown alongside Commit size distribution and code churn balance](docs/media/insights-and-churn.png) | ![Individual project Code hotspots table showing Top files, language types, contributor avatar stacks, and lines added or removed](docs/media/project-hotspots.png) |
|   *Inspect non-excluded file-type shares alongside XS–XL commit size spread, average/median/P90 size, net lines, and optional **Outlier cap** filtering.*   |          *Switch between **Top files** and **Top folders**, sort by lines or commits, filter paths inline, and jump straight to any contributor profile.*           |

|                                                    Product Group Analytics & Exclusion Cascade                                                     |                                                         Individual Project Analytics                                                          |
| :------------------------------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Individual product group page showing Cloud Platform KPIs, group exclusion rules badge, and stacked charts](docs/media/project-group-detail.png) | ![Individual project page showing Core API KPIs, Daily and Weekly activity charts, and Developer contribution](docs/media/project-detail.png) |
|           *Roll up nested repositories with **By developer / By repository** views, weekly trends, and group-level exclusion overrides.*           |                  *Drill into any repository for daily/monthly, weekly, weekday, and hourly trends plus ranked contributors.*                  |

|                                                              Developers Overview                                                               |                                                           Individual Developer Profile                                                           |
| :--------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Developers overview showing photo and initials avatar summary cards and stacked Developer contributions](docs/media/developers-overview.png) | ![Individual developer profile with 12-month Activity matrix, Daily activity chart, and searchable paged Project distribution](docs/media/developer-detail.png) |
|                           *Compare engineering output across custom photo avatars and automatic initials fallbacks.*                           |         *Inspect a 12-month **Activity matrix** (**Commits / Lines** toggle, click any day to filter), **Project distribution**, and trends.*          |

|                                                     Commit Explorer & Excluded File Breakdown                                                     |                                                           Sync Health & File Exclusion Rules                                                           |
| :-----------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Commit explorer with Commit detail modal showing counted and excluded generated files, SHA copy, and branch tags](docs/media/commits-modal.png) | ![Sync page with global File exclusion rules expanded, GitLab generated-file toggle, and synced repository table](docs/media/sync-file-exclusions.png) |
|               *Inspect counted vs. excluded generated files per commit, copy SHAs, view branch tags, and export formula-safe CSVs.*               |            *Configure global glob patterns, toggle GitLab generated-file exclusion, recalculate locally, and monitor repository sync runs.*            |

## Features

### Analytics & Insights
- **Executive KPIs, period deltas & stacked trends** — Track lines changed, additions, deletions, and commits across Dashboard, Group, Project, and Developer views with automatic period-over-period delta badges (`vs prev Nd` and `New` indicators) on KPIs and ranked breakdowns.
- **Language, file-type & hotspot analytics** — Inspect non-excluded file-type shares (`.py`, `.ts`, `.dart`, `Dockerfile`, `.sql`, etc.) and drill into **Code hotspots** (**Top files** and **Top folders** sorted by lines or commits, with contributor avatar stacks).
- **Commit size & code churn insights** — View XS–XL commit size distributions, average/median/P90 sizes, net lines, and additions-vs-deletions balance, plus an optional **Outlier cap** (`500`–`5,000` lines/commit) reconciled across every report and export.
- **Flexible slicing & interactive charts** — Switch between **By developer** and **By repository** views, click chart legend items to toggle series on or off, reveal **Code activity (Weekly)** on 14+ day ranges, and auto-roll **Daily → Monthly** beyond 2 months.
- **Work-rhythm visibility** — Spot coding patterns with a 12-month developer **Activity matrix** (**Commits / Lines** toggle and click-to-filter days), plus **Weekday** and local-**Hour** charts adjusted to each viewer's browser timezone.
- **Shareable URL filters & CSV exports** — Slice every page with 11 calendar presets, persistent multi-select Developer/Project filters, and URL-synced query parameters with a one-click **Share** link button, plus formula-safe **Summary CSV** and **Commit CSV** exports.

### GitLab Sync & Organization
- **Automatic group hierarchy** — Bulk-track GitLab groups and nested subgroups, with automatic path updates whenever repositories move.
- **Resilient background worker** — Multi-branch ingestion, rate-limit backoff, on-demand backfills, and redacted error logs out of the box.
- **Smart file-exclusion cascade** — Exclude migrations, lockfiles, OpenAPI specs, generated code, and build folders via Global → Group → Project rules (`inherit`, `extend`, `override`) with instant local recalculation.
- **Commit explorer & CSV export** — Search, sort, and inspect commit metadata (branches, line stats, GitLab deep links) and export formula-safe CSVs.
- **Live Sync & Activity feed** — Monitor repository sync health and jump straight into recent commits from the top bar.

### People & Identities
- **Unified developer profiles** — Merge multiple Git author emails into one profile with automatic historical commit remapping.
- **Custom avatars & accessible palettes** — Import GitLab avatars, upload custom photos (with initials fallback), and choose from 16 color-blind-friendly chart colors.
- **Unmapped author triage** — Surface unknown Git committers and assign them to developers inline in seconds.

### Security & Deployment
- **Role-based access & encryption** — `admin` and `viewer` roles, Argon2id password hashing, HS256 JWT auth, and Fernet-encrypted GitLab tokens.
- **User, password & theme management** — Manage accounts via UI or CLI with **Last login** tracking, self-service password changes, forced password change on admin resets, and light/dark/system themes.
- **Admin system logs & CSV export** — Search, filter, inspect structured JSON details, and export persisted authentication, user administration, sync worker, and error events from **System -> System logs**.
- **Zero-friction database choice** — Start immediately on SQLite (WAL mode) or scale to PostgreSQL with one codebase and one migration history.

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
- **Scalar API Reference**: <http://localhost:8080/api/scalar>
- **Swagger UI**: <http://localhost:8080/api/docs>

| Service    | Purpose                                                      | Host Port                |
| ---------- | ------------------------------------------------------------ | ------------------------ |
| `frontend` | Nginx serves the React bundle and proxies `/api` to `api`    | `FRONTEND_PORT` (`8080`) |
| `api`      | Runs `alembic upgrade head`, then serves FastAPI             | —                        |
| `worker`   | Runs the GitLab sync worker after `api` passes health checks | —                        |
| `postgres` | Optional PostgreSQL 17 service (`--profile postgres`)        | —                        |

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

| Variable                     | Default                             | Description                                                                                       |
| ---------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `APP_ENV`                    | `development`                       | `development`, `test`, or `production` (Docker defaults to `production`)                          |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | Async SQLAlchemy URL (`sqlite+aiosqlite://` or `postgresql+asyncpg://`)                           |
| `JWT_SECRET_KEY`             | *(dev placeholder)*                 | Signing secret for HS256 JWTs — **required in production** (`>= 32` chars, non-placeholder)       |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | Fernet key for GitLab tokens — **required in production**                                         |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | Default IANA timezone used when syncing `report_date` and as fallback when no `?tz=` is provided  |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | Exclude commits with `parent_count > 1` from reports                                              |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | `exclude` or `include_unknown` for commits without a mapped developer                             |
| `MAX_REPORT_DAYS`            | `366`                               | Maximum allowed reporting window length in days                                                   |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | Interval between scheduled sync runs per active project                                           |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | Initial lookback window on a project's first sync                                                 |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | Sync commits across all repository branches instead of default branch only                        |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | Fetch and record branch names per commit                                                          |
| `ENABLE_API_DOCS`            | `true`                              | Enable Swagger UI (`/api/docs`), Scalar (`/api/scalar`), and OpenAPI schema (`/api/openapi.json`) |
| `VITE_API_BASE_URL`          | `/api/v1`                           | Frontend API base path (build arg in Docker, env var in Vite)                                     |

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
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, logs, projects, sync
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
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users, System Logs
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
- **Interactive API docs**: `/api/scalar` (Scalar) and `/api/docs` (Swagger UI) via the proxy, or `/scalar` and `/docs` directly on the API server
