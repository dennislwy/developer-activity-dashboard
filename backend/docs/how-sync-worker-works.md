# How the Sync Worker Works

**Last Updated: 2026-12-30 17:30:00**

This document explains how the GitLab sync worker collects commits from configured GitLab instances and stores them in SQLite or PostgreSQL for the Developer Activity Dashboard.

---

## 1. Purpose and Process Separation

The backend runs as two processes that share the same domain services, ORM models, and database:

- **API process (`app/main.py`)** — Serves dashboard reports, filters, commit search, CSV exports, and admin actions. Report requests read only from the local database and never call GitLab during page loads.
- **Sync worker (`app/worker_main.py`)** — Runs continuously in the background to pull commits from GitLab on a schedule and to execute manual/backfill runs queued through `POST /api/v1/sync/runs`.

Both manual triggers and scheduled runs execute through the exact same `SyncService` (`app/domains/sync/service.py`) and `SyncRepository` (`app/domains/sync/repository.py`).

```mermaid
flowchart TD
    ADMIN["Admin / API Client"]
    API["FastAPI API (app/main.py)"]
    DB[("SQLite or PostgreSQL")]
    WORKER["Sync Worker (app/worker_main.py)"]
    SVC["SyncService & GitLabClient"]
    GL["GitLab REST API v4"]

    ADMIN -->|"POST /api/v1/sync/runs"| API
    API -->|"Insert queued SyncRun"| DB
    WORKER -->|"Poll every 5s & enqueue due runs"| SVC
    SVC -->|"Claim queued run atomically"| DB
    SVC -->|"Paginated commits, stats & refs"| GL
    SVC -->|"Upsert commits & advance watermark"| DB
```

---

## 2. Main Worker Loop and Scheduling

The standalone worker entrypoint is `python -m app.worker_main` (`app/worker_main.py`).

On startup, it creates a unique `worker_id` (`<hostname>-<8-char-hex>`), registers signal handlers for graceful shutdown (`SIGINT`/`SIGTERM`, with `KeyboardInterrupt` on Windows), and enters a continuous poll loop:

1. **Refresh GitLab groups & project metadata (`sync_all_active_connections_metadata`)**:
   - Runs on worker startup and once every `SYNC_INTERVAL_SECONDS` (default: 15 minutes) for each active GitLab connection.
   - Syncs `gitlab_groups` from `GET /api/v4/groups` and updates GitLab-owned fields (`repository_path`, `web_url`, `default_branch`, `gitlab_group_id`, `archived`, `marked_for_deletion`) when repositories are moved or renamed, preserving admin-edited `name`, `color`, and `is_active`. All GitLab HTTP requests complete before opening a database write transaction so SQLite write locks are never held during network I/O.
   - Individual sync runs (`execute_run`) also perform a best-effort single-project metadata refresh via `GET /api/v4/projects/{gitlab_project_id}` before collecting commits, committing any metadata changes prior to listing commits.
2. **Enqueue due scheduled runs (`enqueue_due_scheduled_runs`)**:
   - Reads all active projects (`projects.is_active = true`) alongside their `project_sync_state` row.
   - Skips any project that already has an open (`queued` or `running`) record in `sync_runs`.
   - Skips any project whose `last_success_at` is newer than `now - SYNC_INTERVAL_SECONDS` (default: 15 minutes).
   - Inserts a `scheduled` row into `sync_runs` for every remaining due project.
3. **Process queued runs (`process_queued_runs`)**:
   - Re-queries `queued` runs before each job (`limit` up to 20 per worker cycle), ordered by trigger priority (`manual` > `backfill` > `scheduled`), then oldest-first (`requested_at ASC`, `id ASC`).
   - Executes each claimed run via `SyncService.execute_run(run_id, worker_id=worker_id)` and re-queries the queue immediately afterward so clicking **Sync now** jumps ahead of any remaining queued `backfill` or `scheduled` runs as soon as the active repository finishes.
4. **Prune expired system logs (`SystemLogService.prune_expired`)**:
   - Once every 24 hours (and on startup), deletes `system_logs` rows older than `SYSTEM_LOG_RETENTION_DAYS` (default: 90 days).
5. **Sleep**:
   - Waits `WORKER_POLL_INTERVAL_SECONDS` (default: 5 seconds) or exits immediately if shutdown was requested.

> **First-run behavior:** When new active projects are added and have never synced (`last_success_at IS NULL`), the worker automatically enqueues a scheduled initial backfill run for every active project on its first poll cycle.

---

## 3. Time Windows and Watermarks

Each `SyncRun` defines a UTC `[window_from, window_to]` range passed to GitLab as `since` and `until`.

| Run Type                                                  | `window_from`                                                                               | `window_to`                                                  | Notes                                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| **First sync** (`watermark_at IS NULL`)                   | `window_to - SYNC_INITIAL_BACKFILL_DAYS` (default: 90 days)                                 | Current UTC time                                             | Applies to both scheduled and manual first runs                                         |
| **Incremental sync** (`watermark_at` exists)              | `watermark_at - SYNC_OVERLAP_SECONDS` (default: 1 hour)                                     | Current UTC time                                             | Overlap catches delayed pushes and out-of-order commits                                 |
| **Manual / backfill override** (`POST /api/v1/sync/runs`) | Explicit `window_from` if supplied; otherwise backfill (90 days) or watermark minus overlap | Explicit `window_to` if supplied; otherwise current UTC time | `trigger="backfill"` always uses the full backfill window when `window_from` is omitted |

### Watermark Advancement Rule

`project_sync_state.watermark_at` and `project_sync_state.last_success_at` advance **only after the entire requested window succeeds without error**:

- `watermark_at` moves forward monotonically (`max(existing_watermark, window_to)`).
- If any page fetch, missing-stats lookup, or database write fails, the transaction rolls back and `watermark_at` stays unchanged so the next run retries the same window without dropping commits.

---

## 4. Portable Atomic Job Claiming

To support both **SQLite (`aiosqlite`)** and **PostgreSQL (`asyncpg`)** with one code path, `SyncRepository.claim_run` does not rely on PostgreSQL-only row locks (`FOR UPDATE SKIP LOCKED`):

1. Verifies the target run is still `queued` and that no other `running` run exists for the same `project_id`.
2. Executes a conditional atomic update:
   ```sql
   UPDATE sync_runs
   SET status = 'running',
       started_at = :now,
       claimed_by = :worker_id,
       attempt = attempt + 1
   WHERE id = :run_id AND status = 'queued'
   ```
3. Checks `result.rowcount == 1`. Only the worker that transitions the row from `queued` to `running` proceeds.

This guarantees at most one active sync per repository and prevents competing watermark updates.

---

## 5. Execution Pipeline per Sync Run

```mermaid
sequenceDiagram
    participant W as Worker
    participant DB as Database
    participant GL as GitLab API

    W->>DB: Claim queued SyncRun (queued -> running)
    W->>DB: Load Project, IntegrationConnection & Developer email map
    opt GITLAB_SYNC_ALL_REFS=true
        W->>GL: GET /projects/{id}/repository/branches (all pages)
        GL-->>W: Branch metadata + head committed_date
    end
    loop Active branches (default or committed_at >= since - 24h)
        W->>GL: GET /projects/{id}/repository/commits?with_stats=true&ref_name=...&since=...&until=...
        loop Until no Link rel="next" or x-next-page
            GL-->>W: Commit page (up to 100 commits)
            opt Commit missing stats
                W->>GL: GET /projects/{id}/repository/commits/{sha}
                GL-->>W: Single commit with stats
            end
        end
    end
    loop Batches of 20 commits (fetch-then-write)
        loop Each commit in batch (HTTP only, no DB write lock)
            opt New or unindexed non-merge commit & GITLAB_COLLECT_FILE_DIFFS=true
                W->>GL: GET /projects/{id}/repository/commits/{sha}/diff (all pages)
                GL-->>W: Per-file diffs & generated_file / too_large flags
                W->>W: Apply global + group + project file-exclusion rules
            end
            opt GITLAB_COLLECT_BRANCH_REFS=true & GITLAB_SYNC_ALL_REFS=false
                W->>GL: GET /projects/{id}/repository/commits/{sha}/refs?type=branch
                GL-->>W: Branch names
            end
        end
        W->>DB: Upsert commits, replace commit_files, upsert commit_branches
        W->>DB: Commit batch transaction (milliseconds)
    end
    W->>DB: Advance project_sync_state watermark & mark SyncRun succeeded
```

### Step-by-Step Details

1. **Credential decryption:** Decrypts `integration_connections.encrypted_credential` in memory using Fernet (`CREDENTIAL_ENCRYPTION_KEY`) and passes it in the `PRIVATE-TOKEN` header. Tokens are never logged or returned by the API.
2. **Commit listing & pagination:**
   - With `GITLAB_SYNC_ALL_REFS=true`, lists branches via `GET /api/v4/projects/{gitlab_project_id}/repository/branches?per_page=100` (which includes `default` and each branch head's `commit.committed_date`). Always walks the default branch and any branch lacking a timestamp, while pruning non-default branches whose head commit is older than `since - 24h` so stale branches do not trigger redundant commit queries. With `GITLAB_SYNC_ALL_REFS=false`, fetches only `ref_name=<default_branch>`.
   - Each fetch queries `GET /api/v4/projects/{gitlab_project_id}/repository/commits` with `with_stats=true`, `per_page=100`, `since`, `until` and `ref_name`.
   - The worker does not use `all=true`. On gitlab.com, `all=true` ignores `page` and returns the same first page every time, so a run would store only the newest 100 commits.
   - Follows `Link` (`rel="next"`) or `x-next-page` headers until exhausted. Never relies on `x-total` or `x-total-pages`.
   - Deduplicates SHAs within the same run while merging every branch name where each SHA was seen (`GitLabCommitData.branches`). A commit present on several branches is stored once with all traversed branch names.
   - Commits that only a tag can reach (on no branch) are not fetched.
3. **Missing statistics protection:**
   - If a commit entry lacks valid non-negative integer `stats.additions` and `stats.deletions`, `GitLabClient` fetches `GET /api/v4/projects/{gitlab_project_id}/repository/commits/{sha}`.
   - If statistics are still absent, the client raises `UpstreamError(code="gitlab_missing_commit_stats")` and fails the run. Missing statistics are **never** silently stored as `0`.
4. **Author identity attribution:**
   - Normalizes each commit's `author_email` via `email.strip().casefold()`.
   - Looks up `developer_id` from `developer_identities`.
   - Unknown emails are saved with `developer_id = NULL`, counted in `sync_runs.commits_unmapped`, and surfaced in `GET /api/v1/developers/unmapped-authors` for admin mapping.
5. **Local reporting date:**
   - Converts `committed_at` (stored in UTC) into `REPORTING_TIMEZONE` (default: `Asia/Kuala_Lumpur`) and stores the local calendar date in `commits.report_date`.
   - This enables fast, portable `GROUP BY report_date` queries on both SQLite and PostgreSQL.
6. **Per-file diff indexing & exclusion rules:**
   - Before processing a batch, the worker loads the effective `FileExclusionMatcher` for the project by cascading **Global → ancestor GitLab group(s) / subgroup(s) → Project** (`inherit` / `extend` / `override`), and queries which SHAs in the batch already have `files_indexed = true`. When a project moves to another GitLab group during metadata sync, its indexed commits are recalculated locally under the new group's rules.
   - For each **new or unindexed non-merge** commit when `GITLAB_COLLECT_FILE_DIFFS=true`, the worker calls `GET /api/v4/projects/{id}/repository/commits/{sha}/diff`, parses hunk additions/deletions per file, saves rows into `commit_files` (without storing patch text), and sums non-excluded files into `commits.additions`/`deletions` while preserving full GitLab counts in `raw_additions`/`raw_deletions`.
   - Summing non-excluded files ensures huge generated files omitted by GitLab (`too_large: true`) cleanly contribute `0`. If no file in a commit is excluded but a real source file is `too_large`, the commit falls back to `raw_additions`/`raw_deletions`.
   - Already-indexed commits (`files_indexed = true`) skip `/diff` on overlapping or repeated syncs and preserve their filtered `additions`/`deletions`. Transient `/diff` lookup failures are logged (with secrets redacted) and fall back to raw stats with `files_indexed = false` so a later backfill can retry.
7. **Idempotent fetch-then-write batched upserts:**
   - Processes commits in batches of **20** (`_COMMIT_BATCH_SIZE = 20`). For each batch, the worker completes all GitLab `/diff` and `/refs` HTTP requests *first* before writing to the database, then upserts commits (`ON CONFLICT (project_id, sha) DO UPDATE` via `app/db/base.py:dialect_upsert`), replaces `commit_files`, upserts `commit_branches`, and commits in one short transaction (milliseconds). This ensures SQLite write locks are never held across GitLab network I/O when the API and worker share a SQLite volume.
   - Tracks `commits_imported` (new SHAs) and `commits_updated` (existing SHAs). Re-syncing or overlapping windows never inflate commit totals.
8. **Branch membership collection (optional):**
   - When `GITLAB_COLLECT_BRANCH_REFS=true` and `GITLAB_SYNC_ALL_REFS=true`, the worker records the branch names observed during the active-branch walk directly into `commit_branches` keyed by `(commit_id, branch_name)` with zero extra `/refs` HTTP requests.
   - When `GITLAB_SYNC_ALL_REFS=false` (or when branch traversal yielded no branch list), it falls back to `GET /api/v4/projects/{id}/repository/commits/{sha}/refs?type=branch` (non-fatal errors are logged with secrets redacted and skipped).

---

## 6. Rate Limits, Retries, and Failure Handling

### Request-Level Protection (`app/domains/integrations/gitlab/client.py`)

- **Bounded concurrency & request pacing:** Each `GitLabClient` guards in-flight HTTP calls with an `asyncio.Semaphore` sized to `GITLAB_MAX_CONCURRENCY_PER_HOST` (default: `4`) and spaces request starts by at least `GITLAB_MIN_REQUEST_INTERVAL_SECONDS` (default: `0.05`s) via a shared per-host cooldown clock.
- **Proactive header throttling:** Inspects `RateLimit-Remaining` and `RateLimit-Reset` on every response. When remaining quota drops to `3–10`, spaces requests evenly until reset (capped at `5s`); when remaining drops to `<= 2`, pauses the host until `RateLimit-Reset` (capped at `60s`) before sending the next request.
- **Retryable failures:** HTTP `429`, `500`, `502`, `503`, `504`, and `httpx.HTTPError` transport failures are retried up to `GITLAB_MAX_RETRIES` times (default: `4`). HTTP `429` also advances the shared host cooldown clock so consecutive runs respect the wait.
- **Backoff calculation:**
  - If GitLab returns a numeric `Retry-After` header, the client waits `min(Retry-After, 60.0)` seconds.
  - Otherwise it uses exponential backoff: `min(0.5 * 2^attempt, 60.0)` seconds.
- **Auth errors:** HTTP `401` and `403` fail immediately with `UpstreamError(code="gitlab_auth_error")` without retrying.

### Run-Level Failure Behavior (`app/domains/sync/service.py`)

- Any unhandled exception rolls back uncommitted changes, redacts secrets from the error text via `redact_secrets()`, sets `sync_runs.status = "failed"`, records `finished_at` and `error_message`, and leaves `project_sync_state.watermark_at` untouched.
- Failed runs, failed metadata refreshes, and unhandled worker loop errors are persisted to `system_logs` (`source="worker"`, `category="sync"`, events `sync.run.failed`, `sync.metadata.failed`, `sync.worker.error`) with secrets redacted so administrators can inspect them in **System -> System logs**.
- The next scheduled cycle (`SYNC_INTERVAL_SECONDS`) or a manual `POST /api/v1/sync/runs` retries the project from the unchanged watermark.

### Known Operational Trade-offs

- Because `GITLAB_COLLECT_BRANCH_REFS=true` records branch names traversed during the active-branch walk, branch badges reflect branches active in that sync window rather than retroactively tagging older commits merged into a new branch later (unless re-synced or backfilled).
- With `GITLAB_COLLECT_FILE_DIFFS=true`, the worker performs one `/commits/{sha}/diff` request per new or unindexed non-merge commit; once indexed (`files_indexed = true`), subsequent incremental syncs skip `/diff` and rule changes recalculate locally from `commit_files` with zero GitLab calls.
- Failed runs are not automatically re-queued immediately using `max_attempts`; they recover on the next scheduled interval or manual trigger.

---

## 7. Database Tables Used

| Table                     | Role in Sync Worker                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `integration_connections` | Provides GitLab `base_url`, `is_active`, and encrypted access token                                                                |
| `gitlab_groups`           | Stores synced GitLab groups, parent links, and group-level file-exclusion settings                                                 |
| `projects`                | Lists active tracked repositories (`gitlab_project_id`, `default_branch`, `connection_id`)                                         |
| `developer_identities`    | Maps normalized author emails to `developer_id`                                                                                    |
| `commits`                 | Stores deduplicated commits keyed by `(project_id, sha)` with effective + raw line stats, `files_indexed`, and `report_date`       |
| `commit_files`            | Stores per-file `(commit_id, file_path)` line counts, `is_generated`, `is_excluded`, and `too_large` flags for local recalculation |
| `file_exclusion_config`   | Stores editable global file-exclusion glob patterns and GitLab generated-file policy                                               |
| `commit_branches`         | Stores observed `(commit_id, branch_name)` memberships                                                                             |
| `project_sync_state`      | Stores per-project `last_success_at` and `watermark_at`                                                                            |
| `sync_runs`               | Acts as both the job queue (`queued` -> `running`) and audit log (`succeeded` / `failed`)                                          |
| `system_logs`             | Persists worker error/failure events (`sync.run.failed`, `sync.metadata.failed`, `sync.worker.error`) and is pruned daily by retention |

---

## 8. Configuration Reference

All settings are loaded from `backend/.env` via `app/core/config.py`:

| Variable                              | Default                             | Description                                                                                                               |
| ------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                        | `sqlite+aiosqlite:///./data/app.db` | Async SQLite or PostgreSQL connection string                                                                              |
| `CREDENTIAL_ENCRYPTION_KEY`           | *(dev fallback)*                    | Fernet key used to decrypt GitLab tokens (required in production)                                                         |
| `REPORTING_TIMEZONE`                  | `Asia/Kuala_Lumpur`                 | IANA timezone used to compute `commits.report_date`                                                                       |
| `GITLAB_SYNC_ALL_REFS`                | `true`                              | `true` fetches the commits of every branch, one branch at a time; `false` fetches only `project.default_branch`           |
| `GITLAB_COLLECT_BRANCH_REFS`          | `true`                              | Fetch observed branch names per commit via `/commits/{sha}/refs?type=branch`                                              |
| `GITLAB_COLLECT_FILE_DIFFS`           | `true`                              | Fetch per-file diff stats once per new/unindexed non-merge commit via `/commits/{sha}/diff` to apply file-exclusion rules |
| `GITLAB_REQUEST_TIMEOUT_SECONDS`      | `30.0`                              | Per-request HTTP timeout to GitLab                                                                                        |
| `GITLAB_MAX_CONCURRENCY_PER_HOST`     | `4`                                 | Max concurrent requests per GitLab client instance                                                                        |
| `GITLAB_MAX_RETRIES`                  | `4`                                 | Max retries for HTTP `429`, `5xx`, and transport errors                                                                   |
| `GITLAB_MIN_REQUEST_INTERVAL_SECONDS` | `0.05`                              | Minimum spacing (seconds) between GitLab HTTP requests per host                                                           |
| `SYNC_INTERVAL_SECONDS`               | `900`                               | Minimum interval (seconds) between scheduled syncs per project (15 min)                                                   |
| `SYNC_OVERLAP_SECONDS`                | `3600`                              | Overlap window (seconds) subtracted from `watermark_at` on incremental syncs (1 hr)                                       |
| `SYNC_INITIAL_BACKFILL_DAYS`          | `90`                                | Number of days fetched on a project's first sync or backfill                                                              |
| `WORKER_POLL_INTERVAL_SECONDS`        | `5`                                 | Sleep duration (seconds) between worker polling cycles                                                                    |
| `SYSTEM_LOG_RETENTION_DAYS`           | `90`                                | Retention window (days) before the worker prunes old rows from `system_logs`                                              |

---

## 9. Running and Monitoring the Worker

### Run Locally

```powershell
uv --directory backend run python -m app.worker_main
```

### Run via Docker Compose

The `worker` service in the root `docker-compose.yml` starts automatically after `api` passes its health check. Run from the repository root:

```powershell
docker compose up -d --build
docker compose logs -f worker
```

### Trigger and Monitor via API

- Queue a manual or backfill sync (Admin): `POST /api/v1/sync/runs`
- Poll a specific sync run: `GET /api/v1/sync/runs/{run_id}`
- View sync health across all projects: `GET /api/v1/sync/status`
