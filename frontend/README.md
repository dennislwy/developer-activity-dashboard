# Developer Activity Dashboard — Frontend

React 19 + TypeScript + Vite 6 single-page application for the **Developer Activity Dashboard**, connected to the FastAPI `/api/v1` backend.

## Prerequisites

- Node.js `22+` (`20+` supported locally; [`Dockerfile`](Dockerfile) builds on `node:22-alpine`)
- `pnpm` `12+` (`12.9.1` pinned in [`Dockerfile`](Dockerfile) and [`pnpm-workspace.yaml`](pnpm-workspace.yaml))
- Running FastAPI backend at `http://127.0.0.1:8000` (see [`../backend/README.md`](../backend/README.md))

## Quick Start

### Using the PowerShell script (Windows)

From the repository root:

```powershell
.\frontend\start-frontend.ps1
```

The script runs `pnpm install` automatically when `node_modules` is missing and starts the Vite dev server at `http://127.0.0.1:5173`.

| Parameter | Default | Description |
| --- | --- | --- |
| `-BindHost` | `127.0.0.1` | Interface address to bind Vite to |
| `-Port` | `5173` | TCP port to listen on |
| `-Open` | `false` | Open the app in the default browser on startup |
| `-Install` | `false` | Force `pnpm install` before starting the server |

Example:

```powershell
.\frontend\start-frontend.ps1 -Install -Open
```

### Manual commands

```bash
cd frontend
pnpm install
pnpm dev
```

Open `http://localhost:5173`. Vite proxies all `/api/*` requests directly to `http://127.0.0.1:8000` (see [`vite.config.ts`](vite.config.ts)).

## Environment Variables

Copy [`.env.example`](.env.example) to `.env.local` if you need to override the API base path:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api/v1` | Base URL prefix for backend REST requests and relative asset URLs (e.g., developer avatars) |

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Vite development server on port `5173` |
| `pnpm typecheck` | Run strict TypeScript project checks (`tsc -b --noEmit`) |
| `pnpm lint` | Run ESLint across all TypeScript/TSX files (`eslint .`, including root configs) |
| `pnpm test` | Run Vitest + Testing Library unit and integration tests once (`vitest run`) |
| `pnpm test:watch` | Run Vitest in interactive watch mode (`vitest`) |
| `pnpm build` | Typecheck and build the production bundle in `dist/` |
| `pnpm preview` | Preview the built production bundle locally |

## Tech Stack

- **Core**: React 19, TypeScript 5.8+ (`5.9` in lockfile), Vite 6
- **Styling & UI**: Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI / shadcn/ui, Lucide icons, Light / Dark / System theme support (`ThemeContext`)
- **Data & Routing**: TanStack Query v5, React Router v7, Recharts
- **Testing**: Vitest (`jsdom`, `15s` timeout), React Testing Library, `@testing-library/user-event` (12 test files under `tests/`)

## Routes & Key Capabilities

| Route | Access | Page & Highlights |
| --- | --- | --- |
| `/login` | Public | Email or username sign-in, Remember me, theme toggle, forgot-password guidance |
| `/dashboard` | Authenticated | KPI cards, persisted **By developer** / **By repository** stack toggle, vertical-flow 3-column **Repository breakdown** (search, pagination, active dev avatar stacks), **Lines changed** (collapsible legend), **Daily** (auto-switches to **Monthly** for ranges `> 2` months), **Weekday**, and **Hour** charts |
| `/projects` | Authenticated | **Active product groups** cards with avatar stacks and last commit date/time, grouped/flat collapsible **Project comparison** table, admin edit/pause/delete controls |
| `/projects/groups/:groupKey` | Authenticated | Group breadcrumbs, persisted stack toggle, Dashboard chart parity, searchable/sortable **Subgroups & repositories** table, commit log, CSV export |
| `/projects/:projectId` | Authenticated | Per-repository KPIs, Daily/Monthly, Weekday, and Hour charts, ranked **Developer contribution**, commit log, CSV export |
| `/developers` | Authenticated | Active developer cards and sortable comparison table (hides 0-commit active developers), admin CRUD with 16 color-blind-friendly chart colors, photo avatar upload/GitLab import, collapsible **Unmapped Git authors** triage |
| `/developers/:developerId` | Authenticated | Per-developer KPIs, Daily/Monthly, Weekday, and Hour charts, searchable 4-per-page **Project distribution**, commit log, CSV export |
| `/commits` | Authenticated | Server-side searchable, sortable, paginated commit log, **Commit detail** modal (clickable project/dev links, inline admin author mapping, SHA copy, branch tags), CSV export |
| `/integrations` | Admin | GitLab connections, group & nested subgroup discovery/bulk tracking, repository tracking |
| `/sync` | Admin | Sync health overview, manual and date-windowed backfill triggers, live polling, run detail inspection |
| `/users` | Admin | User accounts table with **Last login** date & time, role/status filters, create/edit/password-reset/delete modals |

## Production Build & Docker

[`Dockerfile`](Dockerfile) builds the bundle with `node:22-alpine` + `pnpm@12.9.1` (accepting `VITE_API_BASE_URL` as a build arg) and serves `dist/` via `nginx:1.27-alpine` using [`nginx.conf`](nginx.conf) (SPA fallback, `/api/` proxy to `http://api:8000` with `120s` read timeout for CSV exports, and immutable asset caching).

## Project Structure

```text
frontend/
├── src/
│   ├── components/
│   │   ├── charts/           # StackedCategoryChart, DailyActivityChart (Daily/Monthly), BucketedActivityChart, timeBuckets
│   │   ├── filters/          # FilterBar, DateRangePicker (11 presets), MultiSelectFilter
│   │   ├── layout/           # AppShell, AccountMenu, NotificationMenu (Sync & Activity)
│   │   ├── projects/         # ProjectLifecycleDialogs (edit/pause/delete)
│   │   ├── reports/          # KpiGrid, ContributionList, DeveloperAvatar/Stack, DeveloperManagementModals, CommitTable, CommitDetailModal, ExportCsvButton
│   │   └── ui/               # Radix / shadcn primitives
│   ├── context/              # AuthContext, FilterContext (global filters + browser ?tz=), ThemeContext
│   ├── hooks/                # useAnalytics, useCatalog, useChartStackBy, useCommits, useDevelopersAdmin, useIntegrations, useSync, useUsers
│   ├── lib/                  # api client, contributors, dates, projectGroups, utils
│   ├── pages/                # 11 route pages
│   └── types/                # Shared TypeScript API types (api.ts)
├── docs/                     # Architecture guide + show-me-html/how-frontend-works.html
├── tests/                    # 12 Vitest + Testing Library test suites + setup.ts
├── Dockerfile                # Multi-stage Node 22 + Nginx 1.27 build
├── nginx.conf                # SPA + /api reverse proxy configuration
└── start-frontend.ps1        # Windows dev launcher
```

## Architecture Documentation

- **Markdown guide**: [`docs/how-frontend-works.md`](docs/how-frontend-works.md)
- **Visual HTML handbook**: [`docs/show-me-html/how-frontend-works.html`](docs/show-me-html/how-frontend-works.html)
