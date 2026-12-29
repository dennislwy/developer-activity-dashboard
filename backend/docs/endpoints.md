# Backend API Endpoints Reference

**Last Updated: 2026-12-29 23:26:00**

Base prefix: `/api/v1`

Interactive OpenAPI docs (controlled by `ENABLE_API_DOCS`, enabled by default):
- Scalar UI: `GET /scalar` or proxied `GET /api/scalar`
- Swagger UI: `GET /docs` or proxied `GET /api/docs`
- OpenAPI JSON: `GET /openapi.json` or proxied `GET /api/openapi.json`

All endpoints except `GET /api/v1/healthz`, `POST /api/v1/auth/login`, and documentation routes require an authenticated session (`Authorization: Bearer <jwt>` header or `access_token` cookie). Endpoints marked **Admin** require the `admin` role.

Error responses use a consistent JSON envelope:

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

## Common Reporting Query Parameters

Used by `/analytics/summary`, `/analytics/summary/export.csv`, `/analytics/breakdown`, `/analytics/daily`, `/analytics/time-distribution`, `/analytics/files`, `/analytics/commit-insights`, `/commits`, and `/commits/export.csv`:

| Parameter          | Type                  | Description                                                                                                                                                                          |
| ------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `from`             | `YYYY-MM-DD`          | Inclusive local start date in the active timezone (`tz` or `REPORTING_TIMEZONE`, defaults to `to - 6 days`)                                                                          |
| `to`               | `YYYY-MM-DD`          | Inclusive local end date in the active timezone (`tz` or `REPORTING_TIMEZONE`, defaults to today)                                                                                    |
| `developer_ids`    | Comma-separated UUIDs | Omitted = all active developers. Empty (`developer_ids=`) = zero developers (zero totals)                                                                                            |
| `project_ids`      | Comma-separated UUIDs | Omitted = all active projects. Empty (`project_ids=`) = zero projects (zero totals)                                                                                                  |
| `tz`               | IANA timezone         | Optional per-request IANA timezone (e.g. `Asia/Kuala_Lumpur`, `America/New_York`, `UTC`). Defaults to server `REPORTING_TIMEZONE`; invalid values return `422` (`invalid_timezone`). |
| `max_commit_lines` | Integer (`1..1000000`) | Optional upper cap on effective lines changed per commit (`additions + deletions <= max_commit_lines`) to exclude outlier commits across all reconciled reports and exports.         |

---

## Health

| Method | Path              | Auth   | Description                                                             |
| ------ | ----------------- | ------ | ----------------------------------------------------------------------- |
| `GET`  | `/api/v1/healthz` | Public | Verify service liveness, database connectivity, reporting timezone, and build `version` (`<semver>-<short-sha>`). |

---

## Authentication

| Method | Path                  | Auth   | Description                                                                                                                     |
| ------ | --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/v1/auth/login`  | Public | Sign in with `email` (email or username), `password`, and optional `remember_me` to obtain a JWT access token and user profile. |
| `POST` | `/api/v1/auth/logout` | User   | Sign out and clear any `access_token` cookie.                                                                                   |
| `GET`  | `/api/v1/me`          | User   | Return the authenticated user's profile (`id`, `email`, `username`, `display_name`, `role`, `is_active`, `must_change_password`). Allowed even when `must_change_password=true`. |
| `POST` | `/api/v1/me/password` | User   | Self-service password change (`current_password`, `new_password` 8–16 chars with at least one letter and one number, symbols allowed, no spaces) for any signed-in user. Clears `must_change_password` and returns `422` (`invalid_current_password` or `password_unchanged`) on mismatch without signing the user out. |

---

## Users (System -> Users)

| Method   | Path                      | Auth  | Description                                                                                                                                                                                                             |
| -------- | ------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/users`           | Admin | List dashboard user accounts (`?include_inactive=true` by default) with role, active flag, `last_login_at`, and timestamps.                                                                                             |
| `POST`   | `/api/v1/users`           | Admin | Create a dashboard user account (`email`, `username`, `display_name`, `role`, `password` 8–16 chars with letters & numbers, symbols allowed, no spaces, `is_active`). Returns `201` (`409` on duplicate email/username). |
| `PATCH`  | `/api/v1/users/{user_id}` | Admin | Update profile fields, role, active state, or optional new password (omitted/`null` keeps existing password; non-null requires 8–16 chars with letters & numbers, symbols allowed, no spaces, and sets `must_change_password=true` when resetting another user). Prevents self-lockout and removing the last active admin (`409`). |
| `DELETE` | `/api/v1/users/{user_id}` | Admin | Delete a user account. Prevents self-deletion and deleting the last active admin (`409`). Returns `204`.                                                                                                                |

---

## Integrations (System -> Integrations)

GitLab access tokens are **write-only**, encrypted at rest with Fernet, and never returned in read responses.

| Method   | Path                                                                         | Auth  | Description                                                                                                                                                                                                                                 |
| -------- | ---------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/integrations/providers`                                             | Admin | Return supported provider cards (starting with GitLab) with `configured_count`, `connected_count`, and status.                                                                                                                              |
| `GET`    | `/api/v1/integrations/gitlab`                                                | Admin | List configured GitLab connections with status, last verification timestamp, and sanitized last error.                                                                                                                                      |
| `POST`   | `/api/v1/integrations/gitlab`                                                | Admin | Create a GitLab connection (`name`, `base_url`, write-only `access_token`, `is_active`). Returns `201`.                                                                                                                                     |
| `PATCH`  | `/api/v1/integrations/gitlab/{connection_id}`                                | Admin | Update GitLab connection metadata; a blank or omitted `access_token` preserves the existing credential.                                                                                                                                     |
| `DELETE` | `/api/v1/integrations/gitlab/{connection_id}`                                | Admin | Delete a GitLab connection when no tracked projects reference it (`409` if projects are still linked). Returns `204`.                                                                                                                       |
| `POST`   | `/api/v1/integrations/gitlab/{connection_id}/test`                           | Admin | Test live GitLab connectivity and authorized read access; updates stored connection status and `last_verified_at`.                                                                                                                          |
| `GET`    | `/api/v1/integrations/gitlab/{connection_id}/projects`                       | Admin | Discover accessible GitLab repositories (optional `?search=`) with `gitlab_group_id`, `archived`, `marked_for_deletion`, and `already_tracked`.                                                                                             |
| `GET`    | `/api/v1/integrations/gitlab/{connection_id}/groups`                         | Admin | Discover accessible GitLab groups and subgroups (optional `?search=`), cache them in `gitlab_groups`, and return local tracked project counts.                                                                                              |
| `POST`   | `/api/v1/integrations/gitlab/{connection_id}/groups/{gitlab_group_id}/track` | Admin | Bulk-track eligible repositories inside a GitLab group (`include_subgroups`, `exclude_archived`, `exclude_marked_for_deletion`).                                                                                                            |
| `POST`   | `/api/v1/integrations/gitlab/{connection_id}/sync-metadata`                  | Admin | Refresh `gitlab_groups` and update moved or renamed tracked projects (`repository_path`, `web_url`, `default_branch`, `gitlab_group_id`, `archived`, `marked_for_deletion`) while preserving admin-edited `name`, `color`, and `is_active`. |

---

## Developers & Identities

| Method   | Path                                                         | Auth   | Description                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/developers`                                         | User   | List active developers (`?include_inactive=true` for all) with `initials`, `role`, `color`, `avatar_color`, `avatar_url`, and `identities`.                                                     |
| `GET`    | `/api/v1/developers/unmapped-authors`                        | Admin  | List distinct unmapped Git commit authors (`developer_id IS NULL`) with commit counts and latest commit timestamp.                                                                              |
| `POST`   | `/api/v1/developers`                                         | Admin  | Create a developer with optional initial `emails` aliases and backfill attribution on matching commits. Returns `201`.                                                                          |
| `PATCH`  | `/api/v1/developers/{developer_id}`                          | Admin  | Update developer metadata (`display_name`, `role`, `color`, `avatar_color`, `is_active`).                                                                                                       |
| `DELETE` | `/api/v1/developers/{developer_id}`                          | Admin  | Delete a developer and its identities (`409` if commits are linked unless `?force=true` is passed to unlink commits). Returns `204`.                                                            |
| `GET`    | `/api/v1/developers/{developer_id}/avatar`                   | Public | Serve the developer's uploaded raster avatar image (`image/png`, `image/jpeg`, `image/webp`, or `image/gif`) with `ETag` and `X-Content-Type-Options: nosniff`. Returns `404` when none is set. |
| `PUT`    | `/api/v1/developers/{developer_id}/avatar`                   | Admin  | Upload or replace a developer's avatar image (`image_data` base64 data URI; ideal `192x192` px, max `200 KB`). Returns updated developer with cache-busted `avatar_url`.                        |
| `POST`   | `/api/v1/developers/{developer_id}/avatar/gitlab`            | Admin  | Resolve the developer's GitLab `user_id` (saved ID -> email search -> committed project members via `/api/v4/projects/{id}/members/all`), fetch `GET /api/v4/users/{user_id}`, cache `gitlab_user_id` on mapped identities, and fall back to `/api/v4/avatar?email=` only as a last resort (192 px, max `200 KB`). |
| `DELETE` | `/api/v1/developers/{developer_id}/avatar`                   | Admin  | Remove a developer's custom avatar image so the UI falls back to initials (`avatar_url: null`).                                                                                                 |
| `POST`   | `/api/v1/developers/{developer_id}/identities`               | Admin  | Add a normalized email alias (and optional `gitlab_user_id`) and retroactively attribute matching commits. Returns `201`.                                                                       |
| `DELETE` | `/api/v1/developers/{developer_id}/identities/{identity_id}` | Admin  | Delete an identity alias and clear attribution on commits with that email. Returns `204`.                                                                                                       |

---

## Projects

| Method   | Path                                 | Auth  | Description                                                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`    | `/api/v1/projects`                   | User  | List active tracked projects (`?include_inactive=true` for all) with `gitlab_group_id`, `repository_path`, `web_url`, `archived`, `marked_for_deletion`, file-exclusion overrides (`file_exclusion_mode`, `file_exclusion_patterns`, `exclude_gitlab_generated_override`), and chart colour.                                         |
| `GET`    | `/api/v1/projects/groups`            | User  | List synced GitLab groups and subgroups ordered by `full_path` with per-group file-exclusion overrides (`file_exclusion_mode`, `file_exclusion_patterns`, `exclude_gitlab_generated_override`).                                                                                                                                      |
| `PATCH`  | `/api/v1/projects/groups/{group_id}` | Admin | Update per-group file-exclusion rules (`file_exclusion_mode`: `inherit`\|`extend`\|`override`, `file_exclusion_patterns`, `exclude_gitlab_generated_override`) and immediately recalculate indexed commits across all descendant repositories and subgroups locally.                                                                 |
| `POST`   | `/api/v1/projects`                   | Admin | Register a GitLab repository under an existing integration connection and initialize its sync state. Returns `201`.                                                                                                                                                                                                                  |
| `PATCH`  | `/api/v1/projects/{project_id}`      | Admin | Update tracked project metadata (`name`, `description`, `default_branch`, `color`, `is_active`) or per-project file-exclusion overrides (`file_exclusion_mode`, `file_exclusion_patterns`, `exclude_gitlab_generated_override`). Changing file-exclusion settings automatically recalculates that project's indexed commits locally. |
| `DELETE` | `/api/v1/projects/{project_id}`      | Admin | Delete a tracked project and cascade-delete its ingested commits and sync history. Returns `204`.                                                                                                                                                                                                                                    |

---

## Analytics

All analytics endpoints query stored commits using the shared filter and qualification rules (never calling GitLab on page load).

| Method | Path                                  | Auth | Description                                                                                                                                                                                                              |
| ------ | ------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/api/v1/analytics/summary`           | User | Overall KPI totals (`added`, `removed`, `total_lines`, `commits`, `active_projects`, `active_developers`), per-developer rollups with `contribution_percent`, per-project rollups, `data_as_of`, and optional prior-period `comparison` deltas (`?compare=true` by default). |
| `GET`  | `/api/v1/analytics/summary/export.csv` | User | Export per-developer (`?group_by=developer`) or per-project (`?group_by=project`) summary rollups—including net lines, average commit size, addition share, and prior-period deltas—as a formula-safe UTF-8 CSV.          |
| `GET`  | `/api/v1/analytics/breakdown`         | User | Canonical `(project_id, developer_id)` matrix for categorical stacked bar charts.                                                                                                                                        |
| `GET`  | `/api/v1/analytics/daily`             | User | Daily stacked buckets (`?stack_by=developer\|project`) with every calendar date in `[from, to]` zero-filled and weekday labels (`Mon`–`Sun`).                                                                            |
| `GET`  | `/api/v1/analytics/time-distribution` | User | Zero-filled Monday-start weekday (`Mon`–`Sun`) and local hour-of-day (`00:00`–`23:00`) stacked buckets (`?stack_by=developer\|project`) computed in the active timezone (`tz` or `REPORTING_TIMEZONE`).                  |
| `GET`  | `/api/v1/analytics/files`             | User | Non-excluded language/file-type breakdown plus top changed files and directories (`?hotspot_limit=15`, max 50) aggregated from indexed `commit_files` rows alongside `indexed_commits` / `total_commits` coverage.        |
| `GET`  | `/api/v1/analytics/commit-insights`   | User | Commit size distribution buckets (`xs` 0–10, `s` 11–50, `m` 51–200, `l` 201–500, `xl` 501+ lines), avg/median/P90 size stats, net lines, additions-vs-deletions churn ratio, and `outlier_commits_excluded` count.        |

---

## Commits & CSV Export

| Method | Path                                          | Auth | Description                                                                                                                                                                                                                                                                                |
| ------ | --------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/api/v1/commits`                             | User | Filtered, searchable (`?q=`), sortable (`?sort_by=commit\|project\|developer\|added\|removed\|total\|committed_at&sort_dir=asc\|desc`, defaults `committed_at` `desc`), stably paginated (`?page=1&page_size=12`, max 100) commit listing with effective line counts and `excluded_lines`. |
| `GET`  | `/api/v1/projects/{project_id}/commits/{sha}` | User | Full details for a single commit including full message, author metadata, branch list, effective vs. raw/excluded statistics (`raw_added`, `raw_removed`, `raw_total_lines`, `excluded_added`, `excluded_removed`), `files_indexed`, and ordered per-file breakdown (`files`).             |
| `GET`  | `/api/v1/commits/export.csv`                  | User | Export **all** commits matching the active filters, `?q=` search, and `?sort_by=` / `?sort_dir=` sorting as UTF-8 CSV with spreadsheet formula sanitization (`Date,Time,Project,Repository,Developer,Commit,Message,Branches,Lines added,Lines removed,Total lines`).                      |

---

## Sync Management

| Method | Path                         | Auth  | Description                                                                                                                                 |
| ------ | ---------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/sync/status`        | User  | Per-project sync health, `last_success_at`, `watermark_at`, and latest run status/error.                                                    |
| `POST` | `/api/v1/sync/runs`          | Admin | Queue manual or backfill sync runs (`project_ids`, optional `window_from`/`window_to`, `trigger`) for the background worker. Returns `202`. |
| `GET`  | `/api/v1/sync/runs/{run_id}` | User  | Poll execution status, commit counters, and sanitized error details for a sync run.                                                         |

---

## Settings (File Exclusion Rules)

| Method | Path                                           | Auth  | Description                                                                                                                                                                                                                                                      |
| ------ | ---------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/settings/file-exclusions`             | User  | Return active global file-exclusion glob `patterns`, shipped `default_patterns`, `exclude_gitlab_generated` flag, and commit file-indexing coverage (`indexed_commits`, `total_commits`).                                                                        |
| `PUT`  | `/api/v1/settings/file-exclusions`             | Admin | Save global file-exclusion `patterns` and `exclude_gitlab_generated`; when `recalculate` is `true` (default), immediately recalculates `commit_files.is_excluded` and `commits.additions`/`deletions` locally across all indexed commits without calling GitLab. |
| `POST` | `/api/v1/settings/file-exclusions/recalculate` | Admin | Re-evaluate effective commit line counts locally from stored `commit_files` for one optional `project_id` or all projects.                                                                                                                                       |

---

## System Logs (System -> System logs)

| Method | Path                           | Auth  | Description                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/system/logs`          | Admin | Searchable (`?q=`), filterable (`?level=INFO\|WARNING\|ERROR`, `?category=auth\|users\|sync\|integrations\|system`, `?source=api\|worker`, optional `?from=`/`?to=`/`?tz=`), paginated (`?page=1&page_size=25`, max 100) system logs with severity summary `counts` (`total`, `info`, `warning`, `error`). |
| `GET`  | `/api/v1/system/logs/export.csv` | Admin | Export matching system logs (up to 50,000 rows, using the same search and filter query parameters as `GET /api/v1/system/logs`) as a formula-safe UTF-8 CSV in the active timezone.                                                                                                                         |
