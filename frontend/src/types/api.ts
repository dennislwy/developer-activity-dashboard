/**
 * Service liveness and build version metadata returned by `GET /api/v1/healthz`.
 */
export interface HealthResponse {
  status: string;
  database: string;
  timezone: string;
  version: string;
}

/** Severity level stored on a persisted system log entry. */
export type SystemLogLevel = "INFO" | "WARNING" | "ERROR";

/** Functional category stored on a persisted system log entry. */
export type SystemLogCategory = "auth" | "users" | "sync" | "integrations" | "system";

/** Process source that emitted a persisted system log entry. */
export type SystemLogSource = "api" | "worker";

/** Single system log record returned by `GET /api/v1/system/logs`. */
export interface SystemLogItem {
  id: string;
  created_at: string;
  level: SystemLogLevel;
  category: SystemLogCategory;
  event: string;
  message: string;
  actor_user_id: string | null;
  actor_label: string | null;
  source: SystemLogSource;
  request_method: string | null;
  request_path: string | null;
  status_code: number | null;
  ip_address: string | null;
  details: Record<string, unknown>;
}

/** Severity counts computed across the active non-level system log filters. */
export interface SystemLogSummaryCounts {
  total: number;
  info: number;
  warning: number;
  error: number;
}

/** Paginated response returned by `GET /api/v1/system/logs`. */
export interface SystemLogListResponse {
  items: SystemLogItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  counts: SystemLogSummaryCounts;
}

/**
 * Authenticated user profile returned by `/api/v1/auth/login` and `/api/v1/me`.
 */
export interface UserProfile {
  id: string;
  email: string;
  username: string;
  display_name: string;
  role: "admin" | "viewer" | string;
  is_active: boolean;
  must_change_password?: boolean;
}

/**
 * Full user account metadata returned by `GET /api/v1/users`.
 */
export interface ManagedUser extends UserProfile {
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Collection wrapper for `GET /api/v1/users`.
 */
export interface ManagedUserListResponse {
  items: ManagedUser[];
}

/**
 * Payload sent to `POST /api/v1/users` to create a dashboard account.
 */
export interface UserCreateRequest {
  email: string;
  username: string;
  display_name: string;
  role: "admin" | "viewer";
  password: string;
  is_active?: boolean;
}

/**
 * Payload sent to `PATCH /api/v1/users/{user_id}` to update a dashboard account.
 */
export interface UserUpdateRequest {
  email?: string;
  username?: string;
  display_name?: string;
  role?: "admin" | "viewer";
  password?: string;
  is_active?: boolean;
}

/**
 * Credentials submitted to `POST /api/v1/auth/login`.
 */
export interface LoginRequest {
  email: string;
  password: string;
  remember_me: boolean;
}

/**
 * Payload sent to `POST /api/v1/me/password` for self-service password updates.
 */
export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

/**
 * Confirmation returned by `POST /api/v1/me/password`.
 */
export interface ChangePasswordResponse {
  status: string;
}

/**
 * Response returned by `POST /api/v1/auth/login`.
 */
export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_at: string;
  user: UserProfile;
}

/**
 * Git author email alias linked to an internal developer.
 */
export interface DeveloperIdentity {
  id: string;
  developer_id: string;
  email_normalized: string;
  gitlab_user_id: number | null;
  created_at: string;
}

/**
 * Developer catalog entry returned by `GET /api/v1/developers`.
 */
export interface Developer {
  id: string;
  display_name: string;
  initials: string;
  role: string;
  color: string;
  avatar_color: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  identities: DeveloperIdentity[];
}

/**
 * Collection wrapper for `GET /api/v1/developers`.
 */
export interface DeveloperListResponse {
  items: Developer[];
}

/**
 * Payload sent to `POST /api/v1/developers` to create a developer with optional initial emails.
 */
export interface DeveloperCreateRequest {
  display_name: string;
  role?: string;
  color: string;
  avatar_color?: string | null;
  is_active?: boolean;
  emails?: string[];
}

/**
 * Payload sent to `PATCH /api/v1/developers/{developer_id}` to update developer metadata.
 */
export interface DeveloperUpdateRequest {
  display_name?: string;
  role?: string;
  color?: string;
  avatar_color?: string | null;
  is_active?: boolean;
}

/**
 * Payload sent to `PUT /api/v1/developers/{developer_id}/avatar` to upload a developer avatar image.
 */
export interface DeveloperAvatarUploadRequest {
  image_data: string;
}

/**
 * Payload sent to `POST /api/v1/developers/{developer_id}/identities` to map a Git author email.
 */
export interface DeveloperIdentityCreateRequest {
  email: string;
  gitlab_user_id?: number | null;
}

/**
 * Observed unmapped Git author returned by `GET /api/v1/developers/unmapped-authors`.
 */
export interface UnmappedAuthorItem {
  author_email: string;
  author_name: string;
  commit_count: number;
  last_committed_at: string;
}

/**
 * Collection wrapper for `GET /api/v1/developers/unmapped-authors`.
 */
export interface UnmappedAuthorListResponse {
  items: UnmappedAuthorItem[];
}

/**
 * Per-project or per-group strategy for combining parent and scoped file exclusion rules.
 */
export type FileExclusionMode = "inherit" | "extend" | "override";

/**
 * Synced GitLab group or subgroup metadata returned by `GET /api/v1/projects/groups`.
 */
export interface ProjectGroup {
  id: string;
  connection_id: string;
  gitlab_group_id: number;
  parent_gitlab_group_id: number | null;
  name: string;
  path: string;
  full_path: string;
  description: string | null;
  web_url: string;
  file_exclusion_mode?: FileExclusionMode;
  file_exclusion_patterns?: string[];
  exclude_gitlab_generated_override?: boolean | null;
}

/**
 * Payload sent to `PATCH /api/v1/projects/groups/{group_id}` to update group file exclusion rules.
 */
export interface ProjectGroupUpdateRequest {
  file_exclusion_mode?: FileExclusionMode;
  file_exclusion_patterns?: string[];
  exclude_gitlab_generated_override?: boolean | null;
}

/**
 * Response returned by `PATCH /api/v1/projects/groups/{group_id}`.
 */
export interface ProjectGroupUpdateResponse extends ProjectGroup {
  affected_projects: number;
  recalculated_commits: number;
  updated_commits: number;
}

/**
 * Collection wrapper for `GET /api/v1/projects/groups`.
 */
export interface ProjectGroupListResponse {
  items: ProjectGroup[];
}

/**
 * Tracked project metadata returned by `GET /api/v1/projects`.
 */
export interface Project {
  id: string;
  connection_id: string;
  gitlab_project_id: number;
  gitlab_group_id?: number | null;
  name: string;
  repository_path: string;
  description: string | null;
  web_url: string;
  default_branch: string;
  color: string;
  is_active: boolean;
  archived?: boolean;
  marked_for_deletion?: boolean;
  file_exclusion_mode?: FileExclusionMode;
  file_exclusion_patterns?: string[];
  exclude_gitlab_generated_override?: boolean | null;
  created_at: string;
  updated_at: string;
}

/**
 * Collection wrapper for `GET /api/v1/projects`.
 */
export interface ProjectListResponse {
  items: Project[];
}

/**
 * Payload sent to `POST /api/v1/projects` to track a GitLab repository.
 */
export interface ProjectCreateRequest {
  connection_id: string;
  gitlab_project_id: number;
  gitlab_group_id?: number | null;
  name: string;
  repository_path: string;
  description?: string | null;
  web_url: string;
  default_branch: string;
  color: string;
  is_active?: boolean;
  archived?: boolean;
  marked_for_deletion?: boolean;
}

/**
 * Payload sent to `PATCH /api/v1/projects/{project_id}` to update project metadata or active state.
 */
export interface ProjectUpdateRequest {
  name?: string;
  description?: string | null;
  default_branch?: string;
  color?: string;
  is_active?: boolean;
  file_exclusion_mode?: FileExclusionMode;
  file_exclusion_patterns?: string[];
  exclude_gitlab_generated_override?: boolean | null;
}

/**
 * Overall KPI totals returned by `GET /api/v1/analytics/summary`.
 */
export interface AnalyticsTotals {
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
  active_projects: number;
  active_developers: number;
}

/**
 * Per-developer rollup inside `GET /api/v1/analytics/summary`.
 */
export interface DeveloperSummaryItem {
  developer_id: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
  active_projects: number;
  contribution_percent: number;
}

/**
 * Per-project rollup inside `GET /api/v1/analytics/summary`.
 */
export interface ProjectSummaryItem {
  project_id: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
  active_developers: number;
  last_activity_at: string | null;
}

/**
 * Period-over-period delta for a single integer KPI metric.
 */
export interface MetricDelta {
  current: number;
  previous: number;
  diff: number;
  percent: number | null;
}

/**
 * Period-over-period deltas across all top-level KPI metrics.
 */
export interface AnalyticsTotalsDelta {
  added: MetricDelta;
  removed: MetricDelta;
  total_lines: MetricDelta;
  commits: MetricDelta;
  active_projects: MetricDelta;
  active_developers: MetricDelta;
}

/**
 * Period-over-period delta summary for one developer or project.
 */
export interface EntityPeriodDelta {
  id: string;
  previous_total_lines: number;
  previous_commits: number;
  total_lines_diff: number;
  total_lines_delta_percent: number | null;
  commits_diff: number;
  commits_delta_percent: number | null;
}

/**
 * Immediately preceding equal-length period summary and deltas returned by `GET /api/v1/analytics/summary`.
 */
export interface AnalyticsSummaryComparison {
  previous_from: string;
  previous_to: string;
  period_days: number;
  previous_totals: AnalyticsTotals;
  deltas: AnalyticsTotalsDelta;
  developers: EntityPeriodDelta[];
  projects: EntityPeriodDelta[];
}

/**
 * Response returned by `GET /api/v1/analytics/summary`.
 */
export interface AnalyticsSummaryResponse {
  from: string;
  to: string;
  timezone: string;
  totals: AnalyticsTotals;
  developers: DeveloperSummaryItem[];
  projects: ProjectSummaryItem[];
  data_as_of: string | null;
  comparison?: AnalyticsSummaryComparison | null;
}

/**
 * Aggregated non-excluded line and commit volume for one programming language or file type.
 */
export interface LanguageSummaryItem {
  language: string;
  extensions: string[];
  color: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
  files_count: number;
  share_percent: number;
}

/**
 * Per-developer contribution breakdown for a hotspot file or directory.
 */
export interface HotspotContributorItem {
  developer_id: string;
  total_lines: number;
  commits: number;
}

/**
 * Most heavily or frequently changed non-excluded file within the active filter scope.
 */
export interface FileHotspotItem {
  project_id: string;
  project_name: string;
  repository_path: string;
  file_path: string;
  directory: string;
  language: string;
  language_color: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
  active_developers: number;
  contributors?: HotspotContributorItem[];
}

/**
 * Aggregated churn and volume for a repository directory bucket.
 */
export interface DirectoryHotspotItem {
  project_id: string;
  project_name: string;
  directory: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
  files_count: number;
  active_developers?: number;
  contributors?: HotspotContributorItem[];
}

/**
 * Response returned by `GET /api/v1/analytics/files`.
 */
export interface AnalyticsFileInsightsResponse {
  indexed_commits: number;
  total_commits: number;
  total_file_lines: number;
  languages: LanguageSummaryItem[];
  hotspots: FileHotspotItem[];
  directories: DirectoryHotspotItem[];
}

/**
 * Commit count and line volume for a commit size classification bucket.
 */
export interface CommitSizeBucketItem {
  key: "xs" | "s" | "m" | "l" | "xl";
  label: string;
  range_label: string;
  commits: number;
  total_lines: number;
  added: number;
  removed: number;
  percent_commits: number;
}

/**
 * Aggregate commit-size percentiles and additions-vs-deletions churn statistics.
 */
export interface CommitChurnSummary {
  total_commits: number;
  added: number;
  removed: number;
  total_lines: number;
  net_lines: number;
  addition_ratio_percent: number;
  deletion_ratio_percent: number;
  avg_lines_per_commit: number;
  median_lines_per_commit: number;
  p90_lines_per_commit: number;
  max_commit_lines_observed: number;
  outlier_commits_excluded: number;
}

/**
 * Response returned by `GET /api/v1/analytics/commit-insights`.
 */
export interface AnalyticsCommitInsightsResponse {
  max_commit_lines: number | null;
  summary: CommitChurnSummary;
  size_buckets: CommitSizeBucketItem[];
}

/**
 * Single `(project_id, developer_id)` cell in `GET /api/v1/analytics/breakdown`.
 */
export interface BreakdownItem {
  project_id: string;
  developer_id: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
}

/**
 * Response returned by `GET /api/v1/analytics/breakdown`.
 */
export interface AnalyticsBreakdownResponse {
  items: BreakdownItem[];
}

/**
 * Single stacked entity value for one day in `GET /api/v1/analytics/daily`.
 */
export interface DailySeriesItem {
  id: string;
  added: number;
  removed: number;
  total_lines: number;
  commits: number;
}

/**
 * Single calendar day bucket returned by `GET /api/v1/analytics/daily`.
 */
export interface DailyBucketItem {
  date: string;
  weekday: string;
  total_lines: number;
  series: DailySeriesItem[];
}

/**
 * Response returned by `GET /api/v1/analytics/daily`.
 */
export interface AnalyticsDailyResponse {
  stack_by: "developer" | "project";
  timezone: string;
  days: DailyBucketItem[];
}

/**
 * Single Monday-start weekday bucket returned by `GET /api/v1/analytics/time-distribution`.
 */
export interface WeekdayBucketItem {
  weekday_index: number;
  weekday: string;
  total_lines: number;
  commits: number;
  series: DailySeriesItem[];
}

/**
 * Single local hour-of-day bucket (`0`–`23`) returned by `GET /api/v1/analytics/time-distribution`.
 */
export interface HourBucketItem {
  hour: number;
  label: string;
  total_lines: number;
  commits: number;
  series: DailySeriesItem[];
}

/**
 * Response returned by `GET /api/v1/analytics/time-distribution`.
 */
export interface AnalyticsTimeDistributionResponse {
  stack_by: "developer" | "project";
  timezone: string;
  weekdays: WeekdayBucketItem[];
  hours: HourBucketItem[];
}

/**
 * Commit summary row returned by `GET /api/v1/commits`.
 */
export interface CommitListItem {
  project_id: string;
  developer_id: string | null;
  sha: string;
  short_sha: string;
  title: string;
  committed_at: string;
  added: number;
  removed: number;
  total_lines: number;
  excluded_lines?: number;
  branches: string[];
  web_url: string;
}

/**
 * Paginated response returned by `GET /api/v1/commits`.
 */
export interface CommitListResponse {
  items: CommitListItem[];
  page: number;
  page_size: number;
  total: number;
}

/**
 * Per-file line count and exclusion flag returned inside `CommitDetailResponse`.
 */
export interface CommitFileItem {
  file_path: string;
  old_path: string | null;
  added: number;
  removed: number;
  total_lines: number;
  is_generated: boolean;
  is_excluded: boolean;
  too_large: boolean;
}

/**
 * Full commit metadata returned by `GET /api/v1/projects/{project_id}/commits/{sha}`.
 */
export interface CommitDetailResponse {
  project_id: string;
  project_name: string;
  repository_path: string;
  developer_id: string | null;
  developer_name: string | null;
  sha: string;
  short_sha: string;
  title: string;
  message: string;
  author_name: string;
  author_email: string;
  authored_at: string;
  committed_at: string;
  parent_count: number;
  added: number;
  removed: number;
  total_lines: number;
  raw_added?: number;
  raw_removed?: number;
  raw_total_lines?: number;
  excluded_added?: number;
  excluded_removed?: number;
  files_indexed?: boolean;
  files?: CommitFileItem[];
  branches: string[];
  web_url: string;
}

/**
 * Global file-exclusion rules and file-indexing coverage from `GET /api/v1/settings/file-exclusions`.
 */
export interface FileExclusionSettingsResponse {
  patterns: string[];
  default_patterns: string[];
  exclude_gitlab_generated: boolean;
  indexed_commits: number;
  total_commits: number;
  updated_at: string | null;
}

/**
 * Payload sent to `PUT /api/v1/settings/file-exclusions`.
 */
export interface FileExclusionSettingsUpdateRequest {
  patterns: string[];
  exclude_gitlab_generated: boolean;
  recalculate?: boolean;
}

/**
 * Response returned by `PUT /api/v1/settings/file-exclusions`.
 */
export interface FileExclusionSettingsUpdateResponse extends FileExclusionSettingsResponse {
  recalculated_commits: number;
  updated_commits: number;
}

/**
 * Response returned by `POST /api/v1/settings/file-exclusions/recalculate`.
 */
export interface FileExclusionRecalculateResponse {
  recalculated_commits: number;
  updated_commits: number;
}

/**
 * Provider card entry returned by `GET /api/v1/integrations/providers`.
 */
export interface ProviderCard {
  provider: string;
  name: string;
  category: string;
  description: string;
  configured_count: number;
  connected_count: number;
  status: string;
}

/**
 * Collection wrapper for `GET /api/v1/integrations/providers`.
 */
export interface ProviderListResponse {
  items: ProviderCard[];
}

/**
 * GitLab connection metadata returned by `GET /api/v1/integrations/gitlab` (never exposes tokens).
 */
export interface GitLabConnection {
  id: string;
  provider: string;
  name: string;
  base_url: string;
  status: string;
  is_active: boolean;
  last_verified_at: string | null;
  last_error: string | null;
  has_credential: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Collection wrapper for `GET /api/v1/integrations/gitlab`.
 */
export interface GitLabConnectionListResponse {
  items: GitLabConnection[];
}

/**
 * Payload sent to `POST /api/v1/integrations/gitlab`.
 */
export interface GitLabConnectionCreateRequest {
  name: string;
  base_url: string;
  access_token: string;
  is_active?: boolean;
}

/**
 * Payload sent to `PATCH /api/v1/integrations/gitlab/{connection_id}`.
 */
export interface GitLabConnectionUpdateRequest {
  name?: string;
  base_url?: string;
  access_token?: string;
  is_active?: boolean;
}

/**
 * Live test result returned by `POST /api/v1/integrations/gitlab/{connection_id}/test`.
 */
export interface GitLabConnectionTestResponse {
  connection_id: string;
  ok: boolean;
  status: string;
  gitlab_version: string | null;
  checked_at: string;
  error: string | null;
}

/**
 * Repository discovered from GitLab via `GET /api/v1/integrations/gitlab/{connection_id}/projects`.
 */
export interface GitLabDiscoveredProject {
  gitlab_project_id: number;
  gitlab_group_id?: number | null;
  name: string;
  repository_path: string;
  description: string | null;
  web_url: string;
  default_branch: string;
  archived?: boolean;
  marked_for_deletion?: boolean;
  already_tracked: boolean;
}

/**
 * Collection wrapper for GitLab repository discovery.
 */
export interface GitLabDiscoveredProjectListResponse {
  items: GitLabDiscoveredProject[];
}

/**
 * Group or subgroup returned by `GET /api/v1/integrations/gitlab/{connection_id}/groups`.
 */
export interface GitLabDiscoveredGroup {
  gitlab_group_id: number;
  parent_gitlab_group_id: number | null;
  name: string;
  path: string;
  full_path: string;
  description: string | null;
  web_url: string;
  tracked_project_count: number;
}

/**
 * Collection wrapper for discovered GitLab groups.
 */
export interface GitLabDiscoveredGroupListResponse {
  items: GitLabDiscoveredGroup[];
}

/**
 * Options sent to `POST /api/v1/integrations/gitlab/{connection_id}/groups/{gitlab_group_id}/track`.
 */
export interface GitLabTrackGroupRequest {
  include_subgroups?: boolean;
  exclude_archived?: boolean;
  exclude_marked_for_deletion?: boolean;
}

/**
 * Response returned after bulk-tracking repositories under a GitLab group.
 */
export interface GitLabTrackGroupResponse {
  gitlab_group_id: number;
  tracked_count: number;
  already_tracked_count: number;
  skipped_count: number;
  created_project_ids: string[];
}

/**
 * Response returned after syncing GitLab group and tracked project metadata.
 */
export interface GitLabMetadataSyncResponse {
  connection_id: string;
  groups_synced: number;
  projects_updated: number;
  projects_moved: number;
}

/**
 * Per-project sync health summary returned by `GET /api/v1/sync/status`.
 */
export interface ProjectSyncStatusItem {
  project_id: string;
  project_name: string;
  repository_path: string;
  last_success_at: string | null;
  watermark_at: string | null;
  latest_run_id: string | null;
  latest_run_status: string | null;
  latest_run_finished_at: string | null;
  latest_error: string | null;
}

/**
 * Collection wrapper for `GET /api/v1/sync/status`.
 */
export interface SyncStatusResponse {
  items: ProjectSyncStatusItem[];
}

/**
 * Payload sent to `POST /api/v1/sync/runs`.
 */
export interface SyncRunCreateRequest {
  project_ids?: string[];
  window_from?: string;
  window_to?: string;
  trigger?: "manual" | "backfill";
}

/**
 * Single sync run status returned by `/api/v1/sync/runs`.
 */
export interface SyncRun {
  id: string;
  project_id: string;
  status: string;
  trigger: string;
  claimed_by: string | null;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
  window_from: string | null;
  window_to: string | null;
  commits_imported: number;
  commits_updated: number;
  commits_unmapped: number;
  error_message: string | null;
  attempt: number;
  max_attempts: number;
}

/**
 * Response returned by `POST /api/v1/sync/runs`.
 */
export interface SyncRunBatchResponse {
  runs: SyncRun[];
}

/**
 * Structured error envelope returned by the FastAPI backend.
 */
export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}
