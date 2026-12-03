# How the Frontend Works

This document explains the architecture of the React frontend in `frontend/` and how it communicates with the FastAPI `/api/v1` backend.

## 1. Tech Stack

- **Runtime & Bundler:** Vite 6 + React 19 + TypeScript (strict mode) + `pnpm`
- **Styling & Primitives:** Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI primitives (`Dialog`, `Popover`, `Checkbox`, `Slot`) styled in shadcn/ui conventions, `lucide-react` icons
- **Data Fetching & Caching:** TanStack Query v5 (`@tanstack/react-query`)
- **Routing:** `react-router-dom` v7
- **Charts:** Recharts (`BarChart`, `ResponsiveContainer`, custom tooltips, two-line date ticks)
- **Testing:** Vitest + Testing Library + jsdom

## 2. Directory Layout

```text
frontend/
  src/
    components/
      ui/           # Reusable Radix + Tailwind primitives (Button, Dialog, Popover, Checkbox, Input, Skeleton)
      layout/       # AppShell (collapsible sidebar + topbar), AccountMenu, NotificationMenu
      filters/      # DateRangePicker (Monday-start), MultiSelectFilter, FilterBar
      charts/       # StackedCategoryChart, DailyActivityChart
      reports/      # KpiGrid, ContributionList, CommitTable, CommitDetailModal, ExportCsvButton
    context/
      AuthContext.tsx     # JWT session persistence, /me bootstrap, global 401 redirect
      FilterContext.tsx   # Persistent date/developer/project filters and query param builder
    hooks/
      useCatalog.ts       # /developers, /projects
      useAnalytics.ts     # /analytics/summary, /analytics/breakdown, /analytics/daily
      useCommits.ts       # /commits, /projects/{id}/commits/{sha}
      useIntegrations.ts  # /integrations/*, /sync/status, /sync/runs, /projects mutations
      useUsers.ts         # /users CRUD (admin-only)
    lib/
      api.ts              # Fetch client, ApiError, token storage, CSV blob download
      dates.ts            # Monday-based UTC calendar math and DD-MMM-YYYY formatting
      utils.ts            # Class merging, number/percent formatting, avatar tints, timestamps
    pages/
      LoginPage.tsx
      DashboardPage.tsx
      ProjectsPage.tsx
      ProjectDetailPage.tsx
      DevelopersPage.tsx
      DeveloperDetailPage.tsx
      CommitsPage.tsx
      IntegrationsPage.tsx
      SyncPage.tsx
      UsersPage.tsx
    types/
      api.ts              # Typed DTOs matching backend/docs/endpoints.md
    App.tsx               # QueryClient, BrowserRouter, ProtectedRoute, AdminRoute, route tree
    main.tsx              # React DOM root mount
  tests/
    setup.ts              # jsdom polyfills (ResizeObserver, matchMedia) and storage cleanup
    dates.test.ts
    filter-params.test.ts
    dashboard.test.tsx
    integrations.test.tsx
    sync.test.tsx
    users.test.tsx
```

## 3. Authentication & Role Guards

1. `LoginPage` submits `{ email, password, remember_me }` to `POST /api/v1/auth/login`. The `email` field accepts either an email address or a username.
2. `storeToken` saves the returned JWT bearer token in `localStorage` when **Remember me** is checked, or `sessionStorage` when unchecked.
3. On application load, `AuthProvider` checks for a stored token and calls `GET /api/v1/me` to validate the session and populate `user` and `isAdmin`.
4. `apiRequest` attaches `Authorization: Bearer <token>` on every request. Any HTTP `401` on an authenticated call triggers the registered `unauthorizedHandler`, which clears the token, resets the React Query cache, and lets `ProtectedRoute` redirect to `/login`.
5. `AdminRoute` and `AppShell` hide the **System** navigation group (**Integrations**, **Sync**, and **Users**) for `viewer` accounts and redirect direct `/integrations`, `/sync`, and `/users` visits back to `/dashboard`.

## 4. Global Filter State & Omitted-vs-Empty Query Contract

`FilterProvider` keeps `from`, `to`, `selectedDeveloperIds`, and `selectedProjectIds` consistent across all reporting pages:

- The default range is **Last 7 days** computed from the browser's local calendar date.
- Weeks in `DateRangePicker` always begin on **Monday** (`Mo`–`Su`), matching the six approved presets (`Last 7 days`, `Last 30 days`, `This week`, `This month`, `Last week`, `Last month`).
- `buildReportFilterParams` enforces the backend's filter semantics:
  - **All selected** (`null` or every active catalog ID checked) -> omits `developer_ids` / `project_ids` (`undefined`).
  - **Partial subset** -> sends comma-separated UUIDs (`id1,id2`).
  - **Zero selected** (`[]`) -> sends an explicit empty string (`developer_ids=` or `project_ids=`) preserved by `buildQueryString`, so the backend returns zero totals and empty tables rather than falling back to all records.
  - **Detail routes** (`/projects/:projectId`, `/developers/:developerId`) pass `fixedProjectId` or `fixedDeveloperId` to lock one filter control while keeping the other dimension interactive.

## 5. Data Fetching, Caching, and Cancellation

All server state is managed through TanStack Query hooks in `src/hooks/`:

- Every query forwards React Query's `AbortSignal` into `apiRequest`, cancelling stale HTTP requests when filters or routes change rapidly.
- Catalog endpoints (`/developers`, `/projects`) use a `60s` `staleTime` because they power sidebar badges, filter menus, and table/chart lookups across every page.
- Integration and repository mutations (`useCreateGitLabConnection`, `useUpdateGitLabConnection`, `useDeleteGitLabConnection`, `useTestGitLabConnection`, `useTrackProject`, `useDeleteProject`, `useTriggerSyncRun`) automatically invalidate affected query namespaces (`integrations`, `projects`, `sync`, `analytics`, `commits`).

## 6. Visualizations & Reporting Components

- **`StackedCategoryChart`**: Renders stacked columns with fixed per-entity colours, combined total labels above every stack (via a zero-height cap bar carrying `<LabelList>`), and rich tooltips showing `+added`, `−removed`, and `total`. Used for **Lines changed by project** on Dashboard and **Developer contributions** on Developers.
- **`DailyActivityChart`**: Renders every calendar day returned by `GET /api/v1/analytics/daily?stack_by=developer|project`, including zero-activity days, with two-line `26 Nov` / `Thu` axis ticks and automatic horizontal scroll when a range exceeds 14 days.
- **`ContributionList`**: Displays ranked horizontal share bars with one-decimal percentages (e.g., `0.1%`, `100.0%` via `formatPercent`) matching developer cards and the `Developer comparison` table (`Developer | Contribution | Projects | Commits | Added | Removed | Total lines`).
- **`CommitTable` + `CommitDetailModal` + `ExportCsvButton`**: Provides server-side paginated commit browsing (12 rows per page), debounced `?q=` search, copyable SHA and GitLab links, and authenticated full-result CSV downloads via `GET /api/v1/commits/export.csv`.

## 7. Admin Integrations, Sync & Users Workflows

On `/integrations`, administrators can:

1. View provider cards from `GET /api/v1/integrations/providers`.
2. Open **Configure GitLab** to create, edit (leaving the token blank preserves the encrypted backend credential), live-test (`POST /integrations/gitlab/{id}/test`), and delete (`DELETE /integrations/gitlab/{id}`, handling HTTP `409 connection_in_use`) connections.
3. Discover accessible GitLab repositories (`GET /integrations/gitlab/{id}/projects`), track new projects (`POST /projects`), untrack projects (`DELETE /projects/{id}`), and queue manual sync runs (`POST /sync/runs`) for all tracked projects or a single repository.

On `/sync`, administrators can:

1. Monitor repository sync health (`GET /api/v1/sync/status`) with summary counters, status filters, search, and automatic 5-second polling while jobs are `queued` or `running`.
2. Queue incremental `manual` or date-windowed `backfill` sync runs (`POST /api/v1/sync/runs`) for all active repositories or a checked subset.
3. Inspect individual run telemetry (`GET /api/v1/sync/runs/{run_id}`), including imported/updated/unmapped commit counts, worker claim, attempts, and error messages, with 3-second polling while in progress.

On `/users`, administrators can:

1. View, filter, and search all dashboard accounts (`GET /api/v1/users?include_inactive=true`).
2. Create new `admin` or `viewer` accounts (`POST /api/v1/users`), edit existing accounts or reset passwords (`PATCH /api/v1/users/{id}` — leaving password blank preserves the stored hash), and delete accounts (`DELETE /api/v1/users/{id}` with self-lockout and last-admin safeguards).
