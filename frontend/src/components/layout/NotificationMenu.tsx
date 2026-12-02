import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CheckCircle2, Clock, GitCommitHorizontal } from "lucide-react";
import { useSyncStatus } from "@/hooks/useIntegrations";
import { useCommits } from "@/hooks/useCommits";
import { useFilters } from "@/context/FilterContext";
import { formatTimestampParts } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Topbar notification bell popover displaying live repository sync health and recent commits.
 *
 * @returns Notification bell button and live status popover.
 */
export function NotificationMenu() {
  const [open, setOpen] = useState(false);
  const { from, to } = useFilters();
  const syncQuery = useSyncStatus(true);
  const recentCommitsQuery = useCommits(
    {
      from,
      to,
      page: 1,
      page_size: 4,
    },
    open,
  );

  const syncItems = syncQuery.data ?? [];
  const failedItems = syncItems.filter(
    (item) => item.latest_run_status === "failed" || Boolean(item.latest_error),
  );
  const syncedCount = syncItems.filter((item) => Boolean(item.last_success_at)).length;
  const hasAlert = failedItems.length > 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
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
      <PopoverContent align="end" className="w-[360px] p-0">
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

        <div className="max-h-[360px] divide-y divide-[#eceef7] overflow-y-auto">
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

          <div className="px-4 py-3">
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
            ) : (recentCommitsQuery.data?.items.length ?? 0) === 0 ? (
              <p className="text-xs text-[#5e5f6a]">No commits in the active date range.</p>
            ) : (
              <ul className="space-y-2">
                {recentCommitsQuery.data?.items.map((commit) => {
                  const ts = formatTimestampParts(commit.committed_at);
                  return (
                    <li key={`${commit.project_id}-${commit.sha}`} className="flex items-start gap-2">
                      <GitCommitHorizontal
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4d15c9]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-[#191c21]">
                          {commit.title}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#777886]">
                          <span className="font-mono">{commit.short_sha}</span>
                          <span>
                            {ts.date} · {ts.time}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
