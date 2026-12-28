# Backend Database Schema Reference

**Last Updated: 2026-12-28 23:28:00**

Portable relational schema shared by **SQLite (`aiosqlite`)** and **PostgreSQL (`asyncpg`)** through SQLAlchemy 2.0 ORM models and Alembic migrations (`backend/alembic/versions/0001_initial_schema.py` through `0008_system_logs.py`).

## Conventions & Portability

- **Primary Keys:** UUIDv4 (`Uuid(as_uuid=True)`), except composite keys on `commit_branches` and `commit_files`, 1:1 PK `project_id` on `project_sync_state`, and singleton text PK `id` (`"global"`) on `file_exclusion_config`.
- **Timestamps:** Stored via `UTCDateTime` (`DateTime(timezone=True)`), normalizing naive SQLite values to timezone-aware UTC on read and write.
- **Naming Convention (`app/db/base.py`):** Explicit constraint names (`pk_`, `fk_`, `uq_`, `ck_`, `ix_`) ensure portable Alembic batch migrations on SQLite.
- **Upserts:** Dialect-aware `ON CONFLICT` helpers (`dialect_upsert`) support idempotent ingestion on both SQLite and PostgreSQL.

```mermaid
erDiagram
    users {
        uuid id PK
        text email UK
        text username UK
        text role
        bool is_active
    }
    users ||--o{ system_logs : "SET NULL"
    file_exclusion_config {
        text id PK
        text patterns_json
        bool exclude_gitlab_generated
    }
    integration_connections ||--o{ projects : "RESTRICT"
    integration_connections ||--o{ gitlab_groups : "CASCADE"
    projects ||--o{ commits : "CASCADE"
    projects ||--|| project_sync_state : "CASCADE"
    projects ||--o{ sync_runs : "CASCADE"
    developers ||--o{ developer_identities : "CASCADE"
    developers ||--o{ commits : "SET NULL"
    commits ||--o{ commit_branches : "CASCADE"
    commits ||--o{ commit_files : "CASCADE"
```

---

## Authentication & Users

### `users`

Dashboard application accounts used for JWT login (`POST /api/v1/auth/login`), CLI user management (`app.cli`), and admin user management (`/api/v1/users`). Source: `app/domains/auth/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_users`), UUIDv4 | Unique user identifier. |
| `email` | `TEXT` | No | Unique (`uq_users_email`) | Normalized lowercase email address. |
| `username` | `TEXT` | No | Unique (`uq_users_username`) | Normalized lowercase login username. |
| `display_name` | `TEXT` | No | — | Human-readable full name. |
| `role` | `TEXT` | No | `"viewer"` | Access role (`"admin"` or `"viewer"`). |
| `password_hash` | `TEXT` | No | — | Argon2 password hash (`pwdlib`). |
| `is_active` | `BOOLEAN` | No | `true` | Disabled accounts cannot authenticate. |
| `must_change_password` | `BOOLEAN` | No | `false` | Forces the user to change their password on next login (set `true` after admin/CLI password resets). |
| `last_login_at` | `UTCDateTime` | Yes | `NULL` | Most recent successful sign-in timestamp (UTC). |
| `created_at` | `UTCDateTime` | No | `utc_now` | Account creation timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last modification timestamp (UTC). |

---

## Integrations & Tracked Projects

### `integration_connections`

External source-control connections (such as GitLab instances) with Fernet-encrypted credentials. Source: `app/domains/integrations/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_integration_connections`), UUIDv4 | Connection identifier. |
| `provider` | `TEXT` | No | `"gitlab"` | Provider key (part of `uq_integration_connections_provider_url`). |
| `name` | `TEXT` | No | — | Display label shown in System -> Integrations. |
| `base_url` | `TEXT` | No | — | Normalized instance base URL (unique per `provider`). |
| `encrypted_credential` | `TEXT` | No | — | Fernet-encrypted personal access token (never exposed by API). |
| `status` | `TEXT` | No | `"pending"` | Verification state (`"pending"`, `"connected"`, `"error"`). |
| `is_active` | `BOOLEAN` | No | `true` | Active connection toggle. |
| `last_verified_at` | `UTCDateTime` | Yes | `NULL` | Timestamp of the latest successful live test. |
| `last_error` | `TEXT` | Yes | `NULL` | Sanitized error from the latest failed test. |
| `created_at` | `UTCDateTime` | No | `utc_now` | Creation timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last modification timestamp (UTC). |

**Constraints:** `UNIQUE (provider, base_url)` (`uq_integration_connections_provider_url`).

### `gitlab_groups`

Cached GitLab groups and nested subgroups synced from each integration connection. Source: `app/domains/projects/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_gitlab_groups`), UUIDv4 | Internal group identifier. |
| `connection_id` | `UUID` | No | FK -> `integration_connections.id` (`ON DELETE CASCADE`), Indexed | Owning integration connection. |
| `gitlab_group_id` | `BIGINT` | No | — | Numeric GitLab group ID (unique per `connection_id`). |
| `parent_gitlab_group_id` | `BIGINT` | Yes | `NULL`, Indexed | Numeric GitLab parent group ID for nested subgroups. |
| `name` | `TEXT` | No | — | Official GitLab display name (for example, `ecaCentral`). |
| `path` | `TEXT` | No | — | URL slug segment (for example, `ecacentral`). |
| `full_path` | `TEXT` | No | Indexed | Full slash-delimited namespace path (for example, `gsftech/cloud/ecacentral`). |
| `description` | `TEXT` | Yes | `NULL` | Optional GitLab group description. |
| `web_url` | `TEXT` | No | `""` | Browser URL to the group on GitLab. |
| `file_exclusion_mode` | `TEXT` | No | `"inherit"` | Per-group cascade mode (`"inherit"`, `"extend"`, or `"override"`) evaluated top-down from Global → parent group(s) → subgroup → project. |
| `file_exclusion_patterns_json` | `TEXT` | Yes | `NULL` | JSON array of group-specific glob patterns used in `"extend"` or `"override"` mode. |
| `exclude_gitlab_generated_override` | `BOOLEAN` | Yes | `NULL` | Optional per-group override for GitLab `generated_file` exclusion (`NULL` inherits parent policy). |
| `created_at` | `UTCDateTime` | No | `utc_now` | Creation timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last metadata sync timestamp (UTC). |

**Constraints & Indexes:**
- `UNIQUE (connection_id, gitlab_group_id)` (`uq_gitlab_groups_connection_gitlab_group`)
- `INDEX (connection_id)` (`ix_gitlab_groups_connection_id`)
- `INDEX (parent_gitlab_group_id)` (`ix_gitlab_groups_parent_gitlab_group_id`)
- `INDEX (full_path)` (`ix_gitlab_groups_full_path`)

### `projects`

Tracked dashboard projects mapped 1:1 to external GitLab repositories. Source: `app/domains/projects/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_projects`), UUIDv4 | Internal project identifier. |
| `connection_id` | `UUID` | No | FK -> `integration_connections.id` (`ON DELETE RESTRICT`), Indexed | Owning integration connection. |
| `gitlab_project_id` | `BIGINT` | No | — | Numeric GitLab project ID (unique per `connection_id`). |
| `gitlab_group_id` | `BIGINT` | Yes | `NULL`, Indexed | Numeric GitLab group ID when the repository belongs to a group namespace. |
| `name` | `TEXT` | No | — | Display project name on reports and charts. |
| `repository_path` | `TEXT` | No | — | Full GitLab namespace/path (for example, `acme/core-api`); auto-refreshed on sync when moved. |
| `description` | `TEXT` | Yes | `NULL` | Optional repository description. |
| `web_url` | `TEXT` | No | — | Browser URL to the repository on GitLab. |
| `default_branch` | `TEXT` | No | `"main"` | Default Git branch name. |
| `color` | `TEXT` | No | — | Fixed hex colour used in stacked charts and badges. |
| `is_active` | `BOOLEAN` | No | `true` | Inactive projects are excluded from default reporting filters. |
| `archived` | `BOOLEAN` | No | `false` | Whether the repository is archived on GitLab. |
| `marked_for_deletion` | `BOOLEAN` | No | `false` | Whether the repository is scheduled for deletion on GitLab. |
| `file_exclusion_mode` | `TEXT` | No | `"inherit"` | Per-project exclusion strategy: `"inherit"`, `"extend"` (global + project patterns), or `"override"` (project patterns only). |
| `file_exclusion_patterns_json` | `TEXT` | Yes | `NULL` | JSON array of project-specific glob patterns used in `"extend"` or `"override"` mode. |
| `exclude_gitlab_generated_override` | `BOOLEAN` | Yes | `NULL` | Optional per-project override for GitLab `generated_file` exclusion (`NULL` inherits global policy). |
| `created_at` | `UTCDateTime` | No | `utc_now` | Creation timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last modification timestamp (UTC). |

**Constraints & Indexes:**
- `UNIQUE (connection_id, gitlab_project_id)` (`uq_projects_connection_gitlab_project`)
- `INDEX (connection_id)` (`ix_projects_connection_id`)
- `INDEX (gitlab_group_id)` (`ix_projects_gitlab_group_id`)

---

## Developers & Identities

### `developers`

Internal engineering team members displayed across KPIs, charts, and tables. Source: `app/domains/developers/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_developers`), UUIDv4 | Developer identifier. |
| `display_name` | `TEXT` | No | — | Full name displayed in UI and CSV exports. |
| `role` | `TEXT` | No | `"Software Developer"` | Engineering role or title. |
| `color` | `TEXT` | No | — | Fixed hex chart colour for this developer. |
| `avatar_color` | `TEXT` | Yes | `NULL` | Optional custom avatar tint colour. |
| `avatar_data` | `BLOB` / `BYTEA` | Yes | `NULL` | Deferred binary raster avatar image (PNG, JPEG, WebP, or GIF; max 200 KB). |
| `avatar_content_type` | `TEXT` | Yes | `NULL` | Validated MIME type of `avatar_data` (`image/png`, `image/jpeg`, `image/webp`, `image/gif`). |
| `avatar_updated_at` | `UTCDateTime` | Yes | `NULL` | Timestamp of last avatar upload used to cache-bust `avatar_url`. |
| `is_active` | `BOOLEAN` | No | `true` | Inactive developers are excluded from default reporting filters. |
| `created_at` | `UTCDateTime` | No | `utc_now` | Creation timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last modification timestamp (UTC). |

### `developer_identities`

Normalized Git commit author email aliases (and optional GitLab user IDs) mapping commits to a `developers` record. Source: `app/domains/developers/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_developer_identities`), UUIDv4 | Identity mapping identifier. |
| `developer_id` | `UUID` | No | FK -> `developers.id` (`ON DELETE CASCADE`), Indexed | Owning developer record. |
| `email_normalized` | `TEXT` | No | Unique (`uq_developer_identities_email_normalized`) | Trimmed lowercase Git author email address. |
| `gitlab_user_id` | `BIGINT` | Yes | `NULL` | Optional GitLab numeric user ID. |
| `created_at` | `UTCDateTime` | No | `utc_now` | Creation timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last modification timestamp (UTC). |

**Indexes:** `INDEX (developer_id)` (`ix_developer_identities_developer_id`).

---

## Commit History & Branches

### `commits`

Ingested Git commits deduplicated by `(project_id, sha)`. Powers all SQL analytics aggregations, commit search, and CSV exports. Source: `app/domains/commits/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_commits`), UUIDv4 | Internal commit row identifier. |
| `project_id` | `UUID` | No | FK -> `projects.id` (`ON DELETE CASCADE`) | Tracked project containing this commit. |
| `sha` | `TEXT` | No | — | Full 40-character Git commit SHA (unique per `project_id`). |
| `author_name` | `TEXT` | No | — | Raw Git author name from GitLab. |
| `author_email` | `TEXT` | No | — | Normalized Git author email from GitLab. |
| `developer_id` | `UUID` | Yes | FK -> `developers.id` (`ON DELETE SET NULL`) | Resolved internal developer (`NULL` when author email is unmapped). |
| `authored_at` | `UTCDateTime` | No | — | Original Git author timestamp (UTC). |
| `committed_at` | `UTCDateTime` | No | — | Git committer timestamp (UTC); used for ordering and filtering. |
| `report_date` | `DATE` | No | — | Local calendar date of `committed_at` in `REPORTING_TIMEZONE`. |
| `title` | `TEXT` | No | — | First line of the commit message. |
| `message` | `TEXT` | No | — | Full commit message body. |
| `parent_count` | `INTEGER` | No | `1`, `CHECK (parent_count >= 0)` | Number of Git parent commits (`> 1` identifies merge commits). |
| `additions` | `BIGINT` | No | `0`, `CHECK (additions >= 0)` | Effective (non-excluded) lines added used by all reports, charts, and CSV exports. |
| `deletions` | `BIGINT` | No | `0`, `CHECK (deletions >= 0)` | Effective (non-excluded) lines removed used by all reports, charts, and CSV exports. |
| `raw_additions` | `BIGINT` | No | `0`, `CHECK (raw_additions >= 0)` | Full unfiltered additions reported by GitLab before file exclusion rules. |
| `raw_deletions` | `BIGINT` | No | `0`, `CHECK (raw_deletions >= 0)` | Full unfiltered deletions reported by GitLab before file exclusion rules. |
| `files_indexed` | `BOOLEAN` | No | `false` | `true` once per-file diff statistics have been persisted into `commit_files`. |
| `stats_complete` | `BOOLEAN` | No | `true` | `false` if GitLab diff stats failed to load (prevents counting as zero). |
| `web_url` | `TEXT` | No | — | Direct GitLab URL for the commit. |
| `created_at` | `UTCDateTime` | No | `utc_now` | Ingestion timestamp (UTC). |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last update/reattribution timestamp (UTC). |

**Constraints & Indexes:**
- `UNIQUE (project_id, sha)` (`uq_commits_project_sha`)
- `CHECK (additions >= 0)` (`ck_commits_additions_non_negative`)
- `CHECK (deletions >= 0)` (`ck_commits_deletions_non_negative`)
- `CHECK (raw_additions >= 0)` (`ck_commits_raw_additions_non_negative`)
- `CHECK (raw_deletions >= 0)` (`ck_commits_raw_deletions_non_negative`)
- `CHECK (parent_count >= 0)` (`ck_commits_parent_count_non_negative`)
- `INDEX (committed_at)` (`ix_commits_committed_at_desc`)
- `INDEX (project_id, committed_at)` (`ix_commits_project_committed_at`)
- `INDEX (developer_id, committed_at)` (`ix_commits_developer_committed_at`)
- `INDEX (report_date)` (`ix_commits_report_date`)

### `commit_branches`

Observed Git branch memberships associated with each ingested commit. Source: `app/domains/commits/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `commit_id` | `UUID` | No | Composite PK, FK -> `commits.id` (`ON DELETE CASCADE`) | Target commit row. |
| `branch_name` | `TEXT` | No | Composite PK | Branch name where the commit was observed. |
| `observed_at` | `UTCDateTime` | No | — | Timestamp when the sync worker observed this branch link (UTC). |

**Indexes:** `INDEX (branch_name)` (`ix_commit_branches_branch_name`).

### `commit_files`

Per-file line counts parsed once from GitLab commit diffs (without storing raw patch text). Enables instant local recalculation when global or per-project exclusion patterns change. Source: `app/domains/commits/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `commit_id` | `UUID` | No | Composite PK, FK -> `commits.id` (`ON DELETE CASCADE`) | Target commit row. |
| `file_path` | `TEXT` | No | Composite PK | Normalized POSIX repository-relative path (`new_path` or `old_path`). |
| `old_path` | `TEXT` | Yes | `NULL` | Previous path when the file was renamed. |
| `additions` | `BIGINT` | No | `0`, `CHECK (additions >= 0)` | Added lines counted from unified diff hunks for this file. |
| `deletions` | `BIGINT` | No | `0`, `CHECK (deletions >= 0)` | Removed lines counted from unified diff hunks for this file. |
| `is_generated` | `BOOLEAN` | No | `false` | `true` when GitLab reported `generated_file: true` (e.g. `.gitattributes` `linguist-generated=true`). |
| `is_excluded` | `BOOLEAN` | No | `false` | Cached result of evaluating the active global and project file-exclusion rules. |
| `too_large` | `BOOLEAN` | No | `false` | `true` when GitLab omitted or collapsed the patch text due to diff size limits. |

### `file_exclusion_config`

Singleton global configuration storing editable file-exclusion glob patterns. Source: `app/domains/commits/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | PK (`pk_file_exclusion_config`), `"global"` | Singleton configuration row key. |
| `patterns_json` | `TEXT` | No | — | JSON array of normalized glob patterns (falls back to built-in defaults if row is absent). |
| `exclude_gitlab_generated` | `BOOLEAN` | No | `true` | Whether files flagged `generated_file: true` by GitLab are excluded globally. |
| `updated_at` | `UTCDateTime` | No | — | Last modification timestamp (UTC). |

---

## Synchronization State & Run Queue

### `project_sync_state`

One-to-one incremental sync watermark record per tracked project. Source: `app/domains/sync/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `project_id` | `UUID` | No | PK, FK -> `projects.id` (`ON DELETE CASCADE`) | Tracked project identifier. |
| `last_success_at` | `UTCDateTime` | Yes | `NULL` | Completion time of the latest successful sync run (UTC). |
| `watermark_at` | `UTCDateTime` | Yes | `NULL` | High-water mark timestamp used for incremental lookback windows. |
| `updated_at` | `UTCDateTime` | No | `utc_now` (on update) | Last state update timestamp (UTC). |

### `sync_runs`

Database-backed job queue and audit log for scheduled, manual, and backfill repository sync runs. Source: `app/domains/sync/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_sync_runs`), UUIDv4 | Sync run identifier. |
| `project_id` | `UUID` | No | FK -> `projects.id` (`ON DELETE CASCADE`) | Tracked project being synchronized. |
| `status` | `TEXT` | No | `"queued"` | Run lifecycle state (`"queued"`, `"running"`, `"succeeded"`, `"failed"`). |
| `trigger` | `TEXT` | No | `"manual"` | Run origin (`"scheduled"`, `"manual"`, `"backfill"`). |
| `claimed_by` | `TEXT` | Yes | `NULL` | Identifier of the worker process that claimed the run. |
| `requested_at` | `UTCDateTime` | No | `utc_now` | Queue insertion timestamp (UTC). |
| `started_at` | `UTCDateTime` | Yes | `NULL` | Execution start timestamp (UTC). |
| `finished_at` | `UTCDateTime` | Yes | `NULL` | Execution completion/failure timestamp (UTC). |
| `window_from` | `UTCDateTime` | Yes | `NULL` | Optional backfill start bound (UTC). |
| `window_to` | `UTCDateTime` | Yes | `NULL` | Optional backfill end bound (UTC). |
| `commits_imported` | `INTEGER` | No | `0` | New commits inserted during this run. |
| `commits_updated` | `INTEGER` | No | `0` | Existing commits updated during this run. |
| `commits_unmapped` | `INTEGER` | No | `0` | Commits whose author email did not match any `developer_identities` row. |
| `error_message` | `TEXT` | Yes | `NULL` | Sanitized failure summary if `status = "failed"`. |
| `attempt` | `INTEGER` | No | `0` | Current execution attempt counter. |
| `max_attempts` | `INTEGER` | No | `3` | Maximum retry attempts before terminal failure. |

**Indexes:**
- `INDEX (project_id, requested_at)` (`ix_sync_runs_project_requested_at`)
- `INDEX (status, requested_at)` (`ix_sync_runs_status_requested_at`)

---

## System Logs

### `system_logs`

Persisted audit, authentication, user-administration, sync worker, and server error events visible to administrators on **System -> System logs** (`GET /api/v1/system/logs`). Source: `app/domains/logs/models.py`.

| Column | Type | Nullable | Default / Constraint | Description |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | No | PK (`pk_system_logs`), UUIDv4 | Unique log event identifier. |
| `created_at` | `UTCDateTime` | No | `utc_now` | Event timestamp (UTC). |
| `level` | `TEXT` | No | — | Severity level (`"INFO"`, `"WARNING"`, `"ERROR"`). |
| `category` | `TEXT` | No | — | Functional category (`"auth"`, `"users"`, `"sync"`, `"integrations"`, `"system"`). |
| `event` | `TEXT` | No | — | Machine-readable event key (e.g. `"auth.login.succeeded"`, `"sync.run.failed"`). |
| `message` | `TEXT` | No | — | Human-readable redacted event summary. |
| `actor_user_id` | `UUID` | Yes | FK -> `users.id` (`ON DELETE SET NULL`) | Optional acting user UUID. |
| `actor_label` | `TEXT` | Yes | `NULL` | Display actor string (e.g. `"admin (admin@acme.com)"` or `"worker"`). |
| `source` | `TEXT` | No | `"api"` | Process origin (`"api"` or `"worker"`). |
| `request_method` | `TEXT` | Yes | `NULL` | Optional HTTP method (`POST`, `PATCH`, `DELETE`, `GET`). |
| `request_path` | `TEXT` | Yes | `NULL` | Optional HTTP request path. |
| `status_code` | `INTEGER` | Yes | `NULL` | Optional HTTP status code. |
| `ip_address` | `TEXT` | Yes | `NULL` | Optional client IP address. |
| `details_json` | `TEXT` | Yes | `NULL` | Optional redacted JSON object with event metadata. |

**Indexes:**
- `INDEX (created_at)` (`ix_system_logs_created_at`)
- `INDEX (level, created_at)` (`ix_system_logs_level_created_at`)
- `INDEX (category, created_at)` (`ix_system_logs_category_created_at`)
- `INDEX (source, created_at)` (`ix_system_logs_source_created_at`)

---

## Foreign Key Cascade Rules

| Parent Table | Child Table | `ON DELETE` Rule | Effect |
| --- | --- | --- | --- |
| `users` | `system_logs` | `SET NULL` | Deleting a user preserves historical log entries and sets `actor_user_id = NULL`. |
| `integration_connections` | `projects` | `RESTRICT` | Prevents deleting a connection while tracked projects reference it (`409 connection_in_use`). |
| `integration_connections` | `gitlab_groups` | `CASCADE` | Deleting a connection removes all cached GitLab groups under that connection. |
| `projects` | `commits` | `CASCADE` | Deleting a project removes all of its ingested commits. |
| `projects` | `project_sync_state` | `CASCADE` | Deleting a project removes its sync watermark row. |
| `projects` | `sync_runs` | `CASCADE` | Deleting a project removes its sync run history. |
| `commits` | `commit_branches` | `CASCADE` | Deleting a commit removes its observed branch rows. |
| `commits` | `commit_files` | `CASCADE` | Deleting a commit removes its per-file diff statistics. |
| `developers` | `developer_identities` | `CASCADE` | Deleting a developer removes all of their email aliases. |
| `developers` | `commits` | `SET NULL` | Deleting a developer (`?force=true`) preserves commit rows and sets `developer_id = NULL`. |
