# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.9.2] - 2026-12-30

### Added

- **Frontend route & vendor code splitting**: added route-level `React.lazy` with sidebar hover/focus prefetching (`frontend/src/routes/lazyPages.ts`) and Vite `manualChunks` separating `vendor-react`, `vendor-charts`, `vendor-radix`, `vendor-query`, and `vendor-icons` (cutting initial entry bundle size from `1,242.74 kB` to `72.18 kB` and keeping Recharts off non-chart pages).
- **Language, file-type & hotspot analytics** (`GET /api/v1/analytics/files`): deterministic language/extension classification and directory bucketing over non-excluded indexed `commit_files` rows, rendered via `LanguageBreakdownCard` (Dashboard, Project Group, Project, and Developer views) and `HotspotsCard` (Top files / Top folders tabs, By lines / By commits sorting, inline search, and clickable developer avatar stacks in the **Devs** column on Project and Project Group detail pages).
- **Period-over-period trend deltas** on `GET /api/v1/analytics/summary` (`?compare=true` by default), surfacing equal-length prior-window comparisons (`TrendDeltaBadge` with `+N%`, `−N%`, `New`, and `vs prev Nd`) across `KpiGrid` and ranked `ContributionList` panels.
- **Shareable URL filter state & expanded CSV exports**: synchronized `from`, `to`, `developer_ids`, `project_ids`, `max_commit_lines`, and `stack_by` with URL query parameters, added a one-click **Share** link button to `FilterBar`, and added formula-safe CSV exports for per-developer/per-project rollups (`GET /api/v1/analytics/summary/export.csv` on Dashboard, Projects, and Developers) and filtered admin system logs (`GET /api/v1/system/logs/export.csv` on **System logs**).
- **Commit size & code churn insights + Outlier cap** (`GET /api/v1/analytics/commit-insights` and shared `?max_commit_lines=` reporting filter): XS–XL commit size buckets, avg/median/P90 size stats, net lines, additions-vs-deletions balance (`CommitInsightsCard`), and a `FilterBar` **Outlier cap** selector (`500`–`5,000` lines/commit) reconciled across all analytics, commit tables, and CSV exports.
- Admin-only **System logs** page (`/logs`) under the **System** navigation section, backed by the `system_logs` table (Alembic migration `0008_system_logs`), `GET /api/v1/system/logs` (search, severity/category/source/date filters, severity summary counts, and pagination), secret-redacted automatic logging for auth, user administration, sync runs, and `5xx`/unhandled errors, and configurable retention pruning (`SYSTEM_LOG_RETENTION_DAYS`, default `90`).
- Build-time `<semver>-<short-sha>` frontend and backend version reporting in `GET /api/v1/healthz` and the **About Developer Activity** dialog (`APP_GIT_SHA` / `VITE_GIT_SHA` build args with local git SHA fallback).
- Self-service password change (`POST /api/v1/me/password`) accessible from **My account -> Change password** for all signed-in users (`admin` and `viewer`), including per-field show/hide password toggles (`Eye` / `EyeOff`) in `ChangePasswordForm`.
- Forced password change on next login (`users.must_change_password`, Alembic migration `0007_user_must_change_password`) whenever an administrator or CLI resets another user's password, enforced by HTTP `403` (`password_change_required`) on non-auth API routes, a non-dismissible **Password change required** screen in the frontend, and a **Reset pending** status badge on the **Users** page.
- Reusable database schema documentation template (`backend/docs/templates/database.template.md`) and structured **Automatic documentation update** rules in `backend/AGENTS.md` and `frontend/AGENTS.md`.

### Changed

- Reduced GitLab API rate-limit bursts (`HTTP 429`) in `GitLabClient` and `SyncService`: pruned stale non-default branches older than `since - 24h` during `all_refs` sync, recorded walked branch memberships directly instead of calling `/commits/{sha}/refs` per commit when `GITLAB_SYNC_ALL_REFS=true`, added proactive `RateLimit-Remaining` / `RateLimit-Reset` throttling plus `GITLAB_MIN_REQUEST_INTERVAL_SECONDS` (`0.05s`) host pacing, and raised the `Retry-After` cap to `60s`.
- Prioritized `manual` sync runs (**Sync now**) ahead of queued `backfill` and `scheduled` runs in `SyncRepository.list_queued_run_ids`, and updated `SyncService.process_queued_runs` to re-query the queue between jobs so manual requests run immediately after the active repository finishes.
- Enforced an **8–16 character** password policy (at least one letter and one number, symbols allowed, no spaces) on user creation, password resets, and self-service password changes while still allowing legacy passwords on sign-in and as `current_password`.
- Tuned file-backed SQLite pragmas (`busy_timeout=30000`, `connect_args timeout=30`, `synchronous=NORMAL` alongside WAL) and switched sync worker ingestion to fetch-then-write 20-commit batches.

### Fixed

- Fixed `sqlite3.OperationalError: database is locked` when tracking groups or writing via the API while the sync worker runs on shared SQLite volumes by completing all GitLab HTTP requests before opening database write transactions in `SyncService.execute_run` and `IntegrationService.sync_connection_metadata`.
- Fixed `handle_validation_error` (`backend/app/core/exceptions.py`) to serialize Pydantic `ValueError` validation context with `jsonable_encoder` so HTTP `422` responses never fail with a JSON serialization `TypeError`.

## [0.9.1] - 2026-12-16

### Added

- Unified **Group & repositories tracking** collapsible tree in the GitLab integration dialog, with a **Hide tracked** filter, bottom group and repository totals, and an inline-confirmed **Remove** action on tracked groups.
- In-modal **Delete developer** action inside **Edit developer & identities**, with inline confirmation, HTTP `409` force-delete escalation when commits are linked, and automatic redirect to `/developers` when deleted from a developer detail page.

### Changed

- GitLab avatar import (`POST /api/v1/developers/{id}/avatar/gitlab`) now resolves the developer's GitLab `user_id` first (via saved IDs, email search, and committed project members), fetches `GET /api/v4/users/{user_id}`, caches `gitlab_user_id` on mapped identities, and falls back to `/api/v4/avatar?email={email}` only as a last resort.
- Ignored local `docker-compose.prod.yml` deployment manifests in `.gitignore`.

### Fixed

- Removed `simple=true` from GitLab project discovery API requests so archived and deletion-scheduled repository flags are returned and the **Skip archived & deletion-scheduled repositories** filter works as expected.

## [0.9.0] - 2026-12-15

### Added

- **Code activity (Weekly)** stacked bar chart rendered before **Code activity (Weekday)** on the Dashboard, Project Group, Project, and Developer pages whenever the selected inclusive date range spans at least 14 days (Monday-start weekly buckets with horizontal scrolling and compact bar labels beyond 12 weeks).
- 12-month **Activity matrix** calendar heat map directly below the filter bar on the Developer detail page, with a **Commits / Lines** intensity toggle, hover tooltips, and click-to-filter single-day selection.
- Hover-expand overlay on the collapsed desktop sidebar, unclipped `z-30` toggle button, and smooth width/opacity/grid-row transitions (`AppShell`).
- **Sync & Activity** notification menu displays 5 recent commits initially with a compact **View more** button loading 5 more commits at a time up to 20.
- Proxied API documentation endpoints `/api/docs` (Swagger UI), `/api/scalar` (Scalar UI), and `/api/openapi.json` behind Nginx in Docker Compose, controlled together by `ENABLE_API_DOCS` (`enable_api_docs`).
- Developer management for admins: create, edit, deactivate/reactivate and delete developers, with colour and Git author email identities.
- Unmapped authors panel on the Developers page, with quick actions to create a developer or map an email to an existing one.
- "Map author" action in the commit detail modal for commits with an unmapped author.
- "Edit developer" button on the developer detail page for admins.
- GitLab groups sync, a grouped Projects view, a Group Detail page, and bulk group tracking.
- Weekday and hourly code activity charts on the developer and project detail pages.
- Dark theme with a toggle in the account menu.
- System Sync page with a calendar range picker for the sync window.
- System Users page, `/api/v1/users` admin API and a user management CLI.
- Admin-only delete endpoints for developers, projects and GitLab connections.
- Project lifecycle dialogs, comparison tables and sortable table headers.
- Table search, sorting and date presets on the Projects, Developer detail, Project detail and Integrations pages.
- Sorting on the Commit log and the Sync page.
- Avatar stacks for project contributors and a redesigned activity notification menu.
- Docker Compose stack (API, sync worker and frontend) at the repository root.
- `--admin-only` option for the backend seed script.
- `start_all.ps1` launcher and PowerShell scripts to start the API and sync worker.
- Backend and frontend documentation, including the API endpoints and database schema references.
- MIT `LICENSE` file and README badges.
- Per-file commit indexing with configurable file exclusion rules (glob and `.gitignore`-style folder patterns, with inherit, extend and override cascade across Global → GitLab group/subgroup → Project). Excluded files, such as lockfiles, migrations, OpenAPI specs, Flutter/Dart codegen files, HTML handbooks, and build folders, do not count in line totals. Includes the `/api/v1/settings/file-exclusions` and `/api/v1/projects/groups/{group_key}/file-exclusions` endpoints plus local recalculation actions that need no GitLab call.
- File exclusion defaults covering migrations, lockfiles, OpenAPI YAML/JSON specs, Flutter/Dart codegen files, and `.gitignore`-style folder exclusions.
- File exclusion rules card on the Sync page, group file exclusion rules dialog on Project Group pages, and per-file detail in the commit detail modal.
- Interactive clickable chart legends across all stacked bar charts (`StackedCategoryChart`, `DailyActivityChart`, and `BucketedActivityChart`) to toggle series on or off, recalculate stacked totals and tooltips dynamically, and restore hidden series with a **Show all** button.
- Documentation updates: `Last Updated` timestamps across backend and frontend architecture docs, regenerated `show-me-html/*.html` handbooks, and doc-vs-code consistency fixes.
- Developer avatars: upload an image or import one from GitLab.
- Last login tracking for system users, shown on the System Users page.
- "Stack by developer or repository" toggle on the Dashboard and Group Detail charts. The choice is saved in the browser.
- Full-width, multi-column Repository breakdown on the Dashboard, with an avatar stack of active developers.
- Multilingual README translations (简体中文, 繁體中文, 日本語, 한국어, Malay) under `docs/readme/`.
- Preview screenshots, a showcase GIF and a generator script in `docs/media/`.

### Changed

- Reports now follow the browser timezone dynamically for analytics, commits and CSV export.
- Projects with zero commits in the selected range are hidden from Projects tables.
- Contribution percentages show one decimal place.
- Charts show wrapped x-axis labels for long category names.
- `start_all.ps1` binds the frontend to `0.0.0.0` by default and cleans up reliably on reload.
- The default SQLite database path is now `data/app.db`.
- Developers page uses the admin developer list (active and inactive) with a "show inactive" toggle.
- Group Detail and Developer Detail pages use the same layout as the Dashboard.
- Daily activity charts switch to monthly buckets automatically when the date range is long.
- Unmapped authors panel is collapsed by default, and developer cards with zero commits are hidden.
- The Integrations page shows the official GitLab logo.
- Backend and frontend READMEs and docs now match the code.
- Side-navigation and route transitions reset viewport scroll to the top (`AppShell`).
- Removed host port exposure (`API_PORT`) from the Docker Compose `api` service; traffic routes through `frontend` Nginx on port `8080`.
- Aligned backend (`pyproject.toml`, `app/main.py`, `uv.lock`) and frontend (`package.json`) package versions to `0.9.0`.

### Removed

- Obsolete login page screenshot and the old handoff and prototype documents from `docs/`.

### Security

- In production (`APP_ENV=production`), the API now refuses to start, and token signing fails, if `JWT_SECRET_KEY` is empty, is the development placeholder or has fewer than 32 characters.

### Fixed

- Notification menu items show the focus highlight only for keyboard focus (`focus-visible`).
- Actions column on the Sync page stays inside the table bounds.
- GitLab sync stored only the newest 100 commits per project. It now lists branches first, pages through each branch and de-duplicates commit SHAs. `GITLAB_SYNC_ALL_REFS=false` still syncs only the default branch.
