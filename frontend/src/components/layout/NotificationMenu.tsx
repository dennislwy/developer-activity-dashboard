import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CheckCircle2, Clock } from "lucide-react";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import { useSyncStatus } from "@/hooks/useIntegrations";
import { useCommits } from "@/hooks/useCommits";
import { useFilters } from "@/context/FilterContext";
import { formatTimestampParts } from "@/lib/utils";
import type { CommitListItem } from "@/types/api";
import { CommitDetailModal } from "@/components/reports/CommitDetailModal";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const INITIAL_RECENT_COMMITS = 5;
const RECENT_COMMITS_STEP = 5;
const MAX_RECENT_COMMITS = 20;

/**
 * Topbar notification bell popover displaying live repository sync health and recent commits.
 *
 * @returns Notification bell button, live status popover, and commit detail modal.
 */
export function NotificationMenu() {
  const [open, setOpen] = useState(false);
  const [commitLimit, setCommitLimit] = useState(INITIAL_RECENT_COMMITS);
  const [selectedCommit, setSelectedCommit] = useState<CommitListItem | null>(null);
  const { from, to, timezone } = useFilters();
  const syncQuery = useSyncStatus(true);
  const developersQuery = useDevelopers(true);
  const projectsQuery = useProjects(true);
  const recentCommitsQuery = useCommits(
    {
      from,
      to,
      tz: timezone,
      page: 1,
      page_size: commitLimit,
    },
    open,
    true,
  );

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setCommitLimit(INITIAL_RECENT_COMMITS);
    }
  }

  const developersById = useMemo(
    () => Object.fromEntries((developersQuery.data ?? []).map((dev) => [dev.id, dev])),
    [developersQuery.data],
  );
  const projectsById = useMemo(
    () => Object.fromEntries((projectsQuery.data ?? []).map((proj) => [proj.id, proj])),
    [projectsQuery.data],
  );

  const syncItems = syncQuery.data ?? [];
  const failedItems = syncItems.filter(
    (item) => item.latest_run_status === "failed" || Boolean(item.latest_error),
  );
  const syncedCount = syncItems.filter((item) => Boolean(item.last_success_at)).length;
  const hasAlert = failedItems.length > 0;

  const recentCommits = (recentCommitsQuery.data?.items ?? []).slice(0, commitLimit);
  const totalRecentCommits = recentCommitsQuery.data?.total ?? recentCommits.length;
  const maxAvailableCommits = Math.min(totalRecentCommits, MAX_RECENT_COMMITS);
  const canViewMoreCommits = commitLimit < maxAvailableCommits && !recentCommitsQuery.isError;

  return (
    <>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Open sync status and activity notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#e6e7f2] bg-white text-[#5e5f6a] transition-colors hover:border-[#d9d2f7] hover:bg-[#f8f8fd] hover:text-[#4d15c9]"
          >
            <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
            {hasAlert ? (
              <span
                className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#ba1a1a] ring-2 ring-white"
                aria-hidden="true"
              />
            ) : syncedCount > 0 ? (
              <span
                className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#0e6746] ring-2 ring-white"
                aria-hidden="true"
              />
            ) : null}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[380px] p-0">
          <div className="flex items-center justify-between border-b border-[#eceef7] px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-[#191c21]">Sync &amp; Activity</div>
              <div className="text-xs text-[#5e5f6a]">
                {syncItems.length === 0
                  ? "No tracked repositories yet"
                  : `${syncedCount} of ${syncItems.length} repositories synced`}
              </div>
            </div>
            {failedItems.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ffdad6] px-2 py-0.5 text-[11px] font-semibold text-[#93000a]">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {failedItems.length} failed
              </span>
            )}
          </div>

          <div className="max-h-[400px] divide-y divide-[#eceef7] overflow-y-auto">
            {failedItems.length > 0 && (
              <div className="space-y-2 bg-[#fff7f6] px-4 py-3">
                <div className="text-[11px] font-semibold tracking-wider text-[#93000a] uppercase">
                  Sync attention required
                </div>
                {failedItems.slice(0, 3).map((item) => (
                  <div key={item.project_id} className="text-xs">
                    <div className="font-semibold text-[#191c21]">{item.project_name}</div>
                    <div className="truncate text-[#93000a]">
                      {item.latest_error ?? "Latest sync run failed."}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className={canViewMoreCommits ? "px-4 pt-3 pb-1.5" : "px-4 py-3"}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-[#777886] uppercase">
                  Recent commits
                </span>
                <Link
                  to="/commits"
                  onClick={() => setOpen(false)}
                  className="text-xs font-semibold text-[#4d15c9] hover:underline"
                >
                  View all
                </Link>
              </div>
              {recentCommitsQuery.isLoading ? (
                <p className="text-xs text-[#5e5f6a]">Loading recent commits…</p>
              ) : recentCommits.length === 0 ? (
                <p className="text-xs text-[#5e5f6a]">No commits in the active date range.</p>
              ) : (
                <>
                  <ul className="space-y-1">
                    {recentCommits.map((commit) => {
                    const ts = formatTimestampParts(commit.committed_at);
                    const developer = commit.developer_id
                      ? developersById[commit.developer_id]
                      : undefined;
                    const project = projectsById[commit.project_id];
                    const authorLabel = developer?.display_name ?? "Unmapped author";
                    const initials = developer?.initials ?? "?";

                    return (
                      <li key={`${commit.project_id}-${commit.sha}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCommit(commit);
                            setOpen(false);
                          }}
                          className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#f2f3ff]/70 focus-visible:bg-[#f2f3ff]/70 focus:outline-none"
                        >
                          <DeveloperAvatar
                            name={authorLabel}
                            initials={initials}
                            color={developer?.color}
                            avatarUrl={developer?.avatar_url}
                            title={authorLabel}
                            className="mt-0.5 h-7 w-7 text-[10px]"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-[#191c21]">
                              {commit.title}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#5e5f6a]">
                              {project && (
                                <>
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: project.color }}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate font-medium text-[#191c21]">
                                    {project.name}
                                  </span>
                                  <span className="text-[#777886]" aria-hidden="true">
                                    ·
                                  </span>
                                </>
                              )}
                              <span className="shrink-0 font-mono text-[#777886]">
                                {commit.short_sha}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#777886]">
                              {ts.date} · {ts.time}
                            </div>
                          </div>
                        </button>
                      </li>
                      );
                    })}
                  </ul>
                  {canViewMoreCommits && (
                    <button
                      type="button"
                      onClick={() =>
                        setCommitLimit((prev) =>
                          Math.min(prev + RECENT_COMMITS_STEP, MAX_RECENT_COMMITS),
                        )
                      }
                      disabled={recentCommitsQuery.isFetching}
                      className="mt-1 flex w-full items-center justify-center rounded-md py-1 text-xs font-semibold text-[#4d15c9] transition-colors hover:bg-[#f2f3ff]/70 focus-visible:bg-[#f2f3ff]/70 focus:outline-none disabled:opacity-60"
                    >
                      {recentCommitsQuery.isFetching && recentCommitsQuery.isPlaceholderData
                        ? "Loading…"
                        : "View more"}
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="px-4 py-3">
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#777886] uppercase">
                Repository sync status
              </div>
              {syncItems.length === 0 ? (
                <p className="text-xs text-[#5e5f6a]">
                  Connect a GitLab instance to start syncing commits.
                </p>
              ) : (
                <ul className="space-y-2">
                  {syncItems.slice(0, 4).map((item) => {
                    const ts = formatTimestampParts(item.last_success_at);
                    const isOk = Boolean(item.last_success_at) && !item.latest_error;
                    return (
                      <li
                        key={item.project_id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {isOk ? (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-[#0e6746]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Clock
                              className="h-3.5 w-3.5 shrink-0 text-[#777886]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate font-medium text-[#191c21]">
                            {item.project_name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-[#777886]">
                          {item.last_success_at ? `${ts.date} ${ts.time}` : "Pending"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <CommitDetailModal
        projectId={selectedCommit?.project_id ?? null}
        sha={selectedCommit?.sha ?? null}
        onClose={() => setSelectedCommit(null)}
      />
    </>
  );
}
