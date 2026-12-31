# How the Frontend Works

**Last Updated: 2026-12-30 17:16:00**

This document explains the architecture of the React frontend in `frontend/` and how it communicates with the FastAPI `/api/v1` backend.

## 1. Tech Stack

- **Runtime & Bundler:** Vite 6 + React 19 + TypeScript (strict mode) + `pnpm` 12 (route-level `React.lazy` code splitting, hover/focus route prefetching, and vendor chunk splitting in `vite.config.ts`)
- **Styling & Primitives:** Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI primitives (`Dialog`, `Popover`, `Checkbox`, `Slot`) styled in shadcn/ui conventions, `lucide-react` icons, Light / Dark / System theme support
- **Data Fetching & Caching:** TanStack Query v5 (`@tanstack/react-query`)
- **Routing:** `react-router-dom` v7
- **Charts:** Recharts (`BarChart`, `ResponsiveContainer`, custom tooltips, collapsible legends, two-line date ticks)
- **Testing:** Vitest + Testing Library + jsdom (18 test files)

## 2. Directory Layout

```text
frontend/
  src/
    components/
      auth/         # ChangePasswordForm (shared by AccountMenu and ForcePasswordChangeGate)
      ui/           # Reusable Radix + Tailwind primitives (Button, Dialog, Popover, Checkbox, Input, Select, Skeleton)
      icons/        # Brand vector marks (GitLabLogo)
      layout/       # AppShell (collapsible sidebar + topbar), AccountMenu, NotificationMenu (Sync & Activity)
      filters/      # DateRangePicker (Monday-start, 11 presets), MultiSelectFilter, FilterBar
      charts/       # ActivityMatrixChart, activityMatrix, StackedCategoryChart, DailyActivityChart (Daily/Monthly auto-switch), BucketedActivityChart, InteractiveChartLegend, timeBuckets
      projects/     # ProjectLifecycleDialogs (admin edit + file exclusions, pause/activate, delete), ProjectGroupExclusionDialog
      sync/         # FileExclusionRulesCard (collapsible global exclusion pattern editor and local recalculation)
      reports/      # KpiGrid, TrendDeltaBadge, ContributionList, LanguageBreakdownCard, HotspotsCard, CommitInsightsCard,
                    # DeveloperAvatar, DeveloperAvatarStack, DeveloperManagementModals,
                    # SortableTableHead, CommitTable, CommitDetailModal, ExportCsvButton
    context/
      AuthContext.tsx     # JWT session persistence, /me bootstrap, global 401 redirect
      FilterContext.tsx   # Persistent date/developer/project filters, browser ?tz= detection, query param builder
      ThemeContext.tsx    # Light / Dark / System preference (dad_theme) and OS prefers-color-scheme listener
    hooks/
      useCatalog.ts         # /developers, /projects, /projects/groups
      useAnalytics.ts       # /analytics/summary, /analytics/breakdown, /analytics/daily, /analytics/time-distribution, /analytics/files, /analytics/commit-insights
      useChartStackBy.ts    # Persisted By developer / By repository toggle per view (localStorage + ?stack_by= URL sync)
      useChartSeriesVisibility.ts # Interactive hover highlight and click-to-toggle legend visibility state
      useCommits.ts         # /commits, /projects/{id}/commits/{sha}
      useDevelopersAdmin.ts # Admin developer CRUD, identity mapping, avatar upload/GitLab import, unmapped authors
      useIntegrations.ts    # /integrations/*, GitLab groups & projects discovery, /projects & /sync/* mutations, /sync/status polling
      useSystemLogs.ts      # /system/logs searchable/filterable/paginated logs (admin-only)
      useUsers.ts           # /users CRUD (admin-only)
    lib/
      api.ts              # Fetch client, ApiError, token storage, asset URL resolver, CSV blob download
      contributors.ts     # Per-project and per-group contributor aggregation for DeveloperAvatarStack
      dates.ts            # Monday-based UTC calendar math, 11 presets, >2-month detection, formatting
      gitlabDiscoveryTree.ts # Collapsible GitLab group/subgroup/repository discovery tree builder and filters
      passwordPolicy.ts   # Shared 8-16 character password validator (letters, numbers, optional symbols) and UI policy copy
      projectGroups.ts    # GitLab group/subgroup tree builder and breadcrumb resolution
      utils.ts            # Class merging, number/percent formatting, browser timezone, timestamp parts
      version.ts          # Build-time `<semver>-<short-sha>` formatter and FRONTEND_VERSION constant
    pages/
      LoginPage.tsx
      DashboardPage.tsx
      ProjectsPage.tsx
      ProjectGroupDetailPage.tsx
      ProjectDetailPage.tsx
      DevelopersPage.tsx
      DeveloperDetailPage.tsx
      CommitsPage.tsx
      IntegrationsPage.tsx
      SyncPage.tsx
      SystemLogsPage.tsx
      UsersPage.tsx
    routes/
      lazyPages.ts        # React.lazy route entries and hover/focus preloadRoute() helper
    types/
      api.ts              # Typed DTOs matching backend/docs/endpoints.md
    App.tsx               # QueryClient, ThemeProvider, AuthProvider, FilterProvider, route guards & tree
    main.tsx              # React DOM root mount
  tests/
    setup.ts              # jsdom polyfills (ResizeObserver, matchMedia) and storage cleanup
    account-password.test.tsx
    activity-matrix.test.tsx
    chart-labels.test.ts
    chart-legend.test.tsx
    commits.test.tsx
    dashboard.test.tsx
    dates.test.ts
    developers.test.tsx
    filter-params.test.ts
    gitlab-discovery-tree.test.ts
    insights-and-exports.test.tsx
    integrations.test.tsx
    project-groups.test.ts
    projects.test.tsx
    sync.test.tsx
    system-logs.test.tsx
    theme.test.tsx
    users.test.tsx
```

## 3. Authentication, Themes & Role Guards

1. `LoginPage` submits `{ email, password, remember_me }` to `POST /api/v1/auth/login`. The `email` field accepts either an email address or a username.
2. `storeToken` saves the returned JWT bearer token in `localStorage` (`dad_access_token`) when **Remember me** is checked, or `sessionStorage` when unchecked.
3. On application load, `AuthProvider` checks for a stored token and calls `GET /api/v1/me` to validate the session and populate `user` and `isAdmin`.
4. `apiRequest` attaches `Authorization: Bearer <token>` on every request. Any HTTP `401` on an authenticated call triggers `unauthorizedHandler`, clearing the token, resetting the React Query cache, and redirecting to `/login`.
5. `AdminRoute` and `AppShell` hide the **System** navigation group (**Integrations**, **Sync**, **Users**, and **System logs**) for `viewer` accounts and redirect direct `/integrations`, `/sync`, `/users`, and `/logs` visits back to `/dashboard`.
6. `ThemeProvider` manages `light`, `dark`, and `system` appearance preferences in `localStorage` (`dad_theme`), syncing `<html class="dark">` and listening for OS colour-scheme changes.
7. `AccountMenu` provides a self-service **Change password** modal inside the **My account** dialog for both `admin` and `viewer` accounts via `ChangePasswordForm` (with per-field show/hide password toggles, enforcing the 8–16 character policy with letters & numbers and optional symbols, calling `POST /api/v1/me/password`), and an **About Developer Activity** modal displaying build-time `Frontend` (`__APP_VERSION__` + `__APP_GIT_SHA__`) and live `Backend` (`GET /api/v1/healthz`) `<semver>-<short-sha>` versions. When an admin resets a user's password (`must_change_password: true`), `ProtectedRoute` renders `ForcePasswordChangeGate` before mounting dashboard routes or queries until the user sets a new password.

## 4. Global Filter State, Shareable URLs & Omitted-vs-Empty Query Contract

`FilterProvider` keeps `from`, `to`, `timezone`, `selectedDeveloperIds`, `selectedProjectIds`, and `maxCommitLines` consistent across all reporting pages and synchronizes them with shareable URL query parameters (`?from=`, `?to=`, `?developer_ids=`, `?project_ids=`, `?max_commit_lines=`):

- The default range is **Last 7 days** computed from the browser's local calendar date.
- `getBrowserTimeZone()` reads the browser's IANA timezone and forwards it as `?tz=<IANA>` to analytics, commit, and CSV export endpoints so date boundaries and hourly buckets match the viewer's clock.
- Weeks in `DateRangePicker` always begin on **Monday** (`Mo`–`Su`) and expose **11 presets**: `Today`, `Yesterday`, `Last 7 days`, `Last 14 days`, `Last 30 days`, `This week`, `This month`, `This year`, `Last week`, `Last month`, and `Last year`.
- **Outlier cap (`max_commit_lines`)** in `FilterBar` lets viewers optionally exclude commits exceeding `500`, `1,000`, `2,000`, or `5,000` effective lines changed across all reconciled KPIs, charts, file insights, commit tables, and CSV exports.
- **Share link (`buildShareUrl`)** in `FilterBar` copies a reproducible URL encoding the active date range, entity filters, outlier cap, and `?stack_by=` dimension to the clipboard.
- `buildReportFilterParams` enforces the backend's filter semantics:
  - **All selected** (`null` or every active catalog ID checked) -> omits `developer_ids` / `project_ids` (`undefined`).
  - **Partial subset** -> sends comma-separated UUIDs (`id1,id2`).
  - **Zero selected** (`[]`) -> sends an explicit empty string (`developer_ids=` or `project_ids=`) preserved by `buildQueryString`, so the backend returns zero totals and empty tables rather than falling back to all records.
  - **Detail routes** (`/projects/groups/:groupKey`, `/projects/:projectId`, `/developers/:developerId`) lock one filter control while keeping the remaining dimensions interactive.

## 5. Data Fetching, Caching, and Cancellation

All server state is managed through TanStack Query hooks in `src/hooks/`:

- Every query forwards React Query's `AbortSignal` into `apiRequest`, cancelling stale HTTP requests when filters or routes change rapidly.
- Catalog endpoints (`/developers`, `/projects`, `/projects/groups`) use a `60s` `staleTime` because they power sidebar badges, filter menus, group trees, and avatar/colour lookups across every page.
- Admin mutations across integrations, projects, developers, sync, and users automatically invalidate affected query namespaces (`integrations`, `projects`, `developers`, `sync`, `analytics`, `commits`, `users`).

## 6. Visualizations & Reporting Components

- **`StackedCategoryChart`**, **`DailyActivityChart`**, & **`BucketedActivityChart`** (powered by **`InteractiveChartLegend`** & **`useChartSeriesVisibility`**): Render entity-stacked bar charts with hover cross-highlighting, collapsible legends beyond 10 series (`+N more` / `Show less`), and clickable legend items that toggle individual series on and off (`Show all` restores all hidden series) while recalculating bar heights, top totals, and hover tooltips.
  - **`StackedCategoryChart`**: Used for **Lines changed** on Dashboard and Project Group detail pages, and **Developer contributions** on Developers (with zero-height cap bar `<LabelList>` totals).
  - **`DailyActivityChart`**: Plots zero-filled daily stacked bars (`GET /api/v1/analytics/daily`) with two-line `26 Nov` / `Thu` ticks and horizontal scroll beyond 14 days; auto-switches to **Code activity (Monthly)** via `BucketedActivityChart` when the range exceeds 2 calendar months (`isDateRangeMoreThanTwoMonths`).
  - **`BucketedActivityChart`**: Plots **Code activity (Weekly)** (Monday-start weekly buckets rendered before Weekday whenever the selected date range spans at least 14 days on Dashboard, Project Group, Project, and Developer pages), **Code activity (Weekday)** (`Mon`–`Sun`), **Code activity (Hour)** (`00`–`23`, with timezone badge) from `GET /api/v1/analytics/time-distribution`, and monthly rollups.
- **`ActivityMatrixChart`**: Renders a 12-month calendar heat map directly below the filter bar on `DeveloperDetailPage`, with a **Commits / Lines** intensity toggle, hover tooltips, and click-to-filter single-day selection.
- **`KpiGrid` + `TrendDeltaBadge`**: Displays top-level KPIs with color-coded period-over-period delta badges (`+N%`, `−N%`, `New`, `0.0%` vs previous equal-length window) returned inside `GET /api/v1/analytics/summary`.
- **`ContributionList`**: Displays ranked horizontal share bars with one-decimal percentages (`formatPercent`), compact period-over-period trend delta pills, optional active developer avatar stacks (`DeveloperAvatarStack`), inline search, count badge, pagination, and either single-column `"list"` mode (`Developer contribution`, `Project distribution` at 4/page) or vertical-flow 3-column `"grid"` mode (`Repository breakdown` at 9/page).
- **`LanguageBreakdownCard`**: Renders a proportional file-type composition bar and ranked breakdown of non-excluded languages/extensions (`GET /api/v1/analytics/files`) on Dashboard, Project Group, Project, and Developer views.
- **`HotspotsCard`**: Renders searchable **Top files** and **Top folders** churn tables sorted **By lines** or **By commits** (`GET /api/v1/analytics/files`) on Project and Project Group detail pages.
- **`CommitInsightsCard`**: Renders commit-size percentile cards (**Avg / commit**, **Median**, **P90 size**, **Net lines**), an **Additions vs. Deletions** code churn balance bar, **XS–XL** commit size distribution bars, and an active outlier-exclusion badge (`GET /api/v1/analytics/commit-insights`) on Dashboard, Project Group, Project, and Developer views.
- **`useChartStackBy`**: Persists each view's **By developer** / **By repository** selection in `localStorage` (`dad_dashboard_stack_by`, `dad_project_group_stack_by`) and syncs `?stack_by=` in the URL.
- **`CommitTable` + `CommitDetailModal` + `ExportCsvButton`**: Provides server-side paginated, sortable commit browsing (12 rows/page), debounced `?q=` search, clickable project/developer drill-down links, inline admin author mapping, copyable SHA, branch tags, counted vs. excluded file breakdowns (`Raw` / `Excluded` stats and file list), GitLab deep links, and authenticated full-dataset CSV downloads via `/commits/export.csv`, `/analytics/summary/export.csv` (Summary CSV on Dashboard, Projects, and Developers), and `/system/logs/export.csv` (System logs CSV).

## 7. Admin Management Workflows

- **Projects & Groups (`/projects`, `/projects/groups/:groupKey`, `/integrations`)**: Discover and bulk-track GitLab groups, nested subgroups, and individual repositories in a unified collapsible **Group & repositories tracking** tree (with **Hide tracked** filter, archived/deletion-scheduled exclusion, bottom group/repo totals, and inline-confirmed **Remove** on tracked groups), sync moved repository metadata, edit/pause/delete tracked projects, and inspect group-level rolled-up analytics.
- **File Exclusion Rules (`/sync`, `/projects/groups/:groupKey`, `ProjectEditDialog`)**: Configure global glob/folder exclusion rules on **Sync** (with default presets, `.gitattributes` `generated_file` toggle, and local recalculation) and configure **Inherit / Extend / Override** cascades on individual project groups or repositories.
- **Developers & Identities (`/developers`, `/developers/:developerId`)**: Create, edit, deactivate, and delete developers (including an in-modal **Delete developer** action inside **Edit developer & identities** with inline confirmation, `409` force-delete escalation, and redirect to `/developers` from the detail page); pick from 16 Okabe-Ito & Paul Tol color-blind-friendly chart colors; upload/remove custom avatars (ideal `192 × 192` px, max `200 KB`) or import avatars directly from GitLab; map multiple Git author emails with historical commit remapping; and triage unmapped Git authors from a collapsible panel.
- **Sync (`/sync`)**: Monitor repository sync health (`GET /api/v1/sync/status`), trigger incremental `manual` or date-windowed `backfill` runs (`POST /api/v1/sync/runs`), and inspect live run telemetry with automatic polling while jobs are queued or running.
- **Users (`/users`)**: View, filter, and search accounts (including **Last login** date & time and **Reset pending** status badges), create `admin` or `viewer` users, edit profiles or reset passwords (8–16 character policy with letters, numbers, and optional symbols, flagging the account for mandatory password change on next login), and delete accounts with self-lockout and last-admin safeguards.
- **System logs (`/logs`)**: Search, filter (severity tabs/KPI cards, category, source, date range), paginate, export matching logs as CSV (`GET /api/v1/system/logs/export.csv`), and inspect persisted auth, user administration, sync worker, and server error events with structured JSON details.
