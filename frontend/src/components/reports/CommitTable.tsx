import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, GitBranch } from "lucide-react";
import { avatarTint, formatNumber, formatTimestampParts } from "@/lib/utils";
import type { CommitSortColumn } from "@/hooks/useCommits";
import type { CommitListItem, Developer, Project } from "@/types/api";
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Props accepted by `CommitTable`.
 */
export interface CommitTableProps {
  /** Commit summary rows for the current page. */
  commits: CommitListItem[];
  /** Lookup map of project UUID to project catalog metadata. */
  projectsById: Record<string, Project>;
  /** Lookup map of developer UUID to developer catalog metadata. */
  developersById: Record<string, Developer>;
  /** Whether the commit query is currently loading. */
  isLoading?: boolean;
  /** Whether to show the Project column (hide on Project detail). */
  showProject?: boolean;
  /** Whether to show the Developer column (hide on Developer detail). */
  showDeveloper?: boolean;
  /** Current 1-based page number. */
  page: number;
  /** Rows per page. */
  pageSize: number;
  /** Total matching commits across all pages. */
  total: number;
  /** Page navigation callback. */
  onPageChange: (nextPage: number) => void;
  /** Callback invoked when a commit row is clicked to open the detail modal. */
  onSelectCommit: (commit: CommitListItem) => void;
  /** Active sort column when column sorting is enabled. */
  sortBy?: CommitSortColumn;
  /** Active sort direction when column sorting is enabled. */
  sortDir?: SortDirection;
  /** Callback invoked when a sortable column header is clicked. */
  onSortChange?: (column: CommitSortColumn) => void;
  /** Message displayed when no commits match. */
  emptyMessage?: string;
}

/**
 * Paginated commit activity table with clickable rows, project/developer links, and diff metrics.
 *
 * @param props - Commit rows, catalog maps, column flags, pagination state, and selection handler.
 * @returns Responsive commit table with pagination footer.
 */
export function CommitTable({
  commits,
  projectsById,
  developersById,
  isLoading = false,
  showProject = true,
  showDeveloper = true,
  page,
  pageSize,
  total,
  onPageChange,
  onSelectCommit,
  sortBy = "committed_at",
  sortDir = "desc",
  onSortChange,
  emptyMessage = "No commits match the active filters.",
}: CommitTableProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, total);

  if (isLoading && commits.length === 0) {
    return (
      <div className="space-y-2.5 p-5">
        {Array.from({ length: 6 }, (_, idx) => (
          <Skeleton key={idx} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (commits.length === 0) {
    return (
      <div className="px-6 py-14 text-center text-sm text-[#5e5f6a]">{emptyMessage}</div>
    );
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-y border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
              {onSortChange ? (
                <>
                  <SortableTableHead
                    column="commit"
                    label="Commit"
                    activeColumn={sortBy}
                    direction={sortDir}
                    onSort={onSortChange}
                    align="left"
                    className="py-3 pr-3 pl-5"
                  />
                  {showProject && (
                    <SortableTableHead
                      column="project"
                      label="Project"
                      activeColumn={sortBy}
                      direction={sortDir}
                      onSort={onSortChange}
                      align="left"
                      className="px-3 py-3"
                    />
                  )}
                  {showDeveloper && (
                    <SortableTableHead
                      column="developer"
                      label="Developer"
                      activeColumn={sortBy}
                      direction={sortDir}
                      onSort={onSortChange}
                      align="left"
                      className="px-3 py-3"
                    />
                  )}
                  <SortableTableHead
                    column="added"
                    label="Added"
                    activeColumn={sortBy}
                    direction={sortDir}
                    onSort={onSortChange}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="removed"
                    label="Removed"
                    activeColumn={sortBy}
                    direction={sortDir}
                    onSort={onSortChange}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="total"
                    label="Total"
                    activeColumn={sortBy}
                    direction={sortDir}
                    onSort={onSortChange}
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="committed_at"
                    label="Committed"
                    activeColumn={sortBy}
                    direction={sortDir}
                    onSort={onSortChange}
                    className="py-3 pr-5 pl-3"
                  />
                </>
              ) : (
                <>
                  <th className="py-3 pr-3 pl-5">Commit</th>
                  {showProject && <th className="px-3 py-3">Project</th>}
                  {showDeveloper && <th className="px-3 py-3">Developer</th>}
                  <th className="px-3 py-3 text-right">Added</th>
                  <th className="px-3 py-3 text-right">Removed</th>
                  <th className="px-3 py-3 text-right">Total</th>
                  <th className="py-3 pr-5 pl-3 text-right">Committed</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f0f1f8]">
            {commits.map((commit) => {
              const project = projectsById[commit.project_id];
              const developer = commit.developer_id ? developersById[commit.developer_id] : undefined;
              const ts = formatTimestampParts(commit.committed_at);

              return (
                <tr
                  key={`${commit.project_id}-${commit.sha}`}
                  onClick={() => onSelectCommit(commit)}
                  className="cursor-pointer transition-colors hover:bg-[#f8f8fd]"
                >
                  <td className="max-w-[380px] py-3.5 pr-3 pl-5">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 rounded-md bg-[#f2f3ff] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#4d15c9]">
                        {commit.short_sha}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#191c21]">
                          {commit.title}
                        </div>
                        {commit.branches.length > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {commit.branches.slice(0, 3).map((branch) => (
                              <span
                                key={branch}
                                className="inline-flex items-center gap-1 rounded bg-[#f1f2f9] px-1.5 py-0.5 font-mono text-[10px] text-[#5e5f6a]"
                              >
                                <GitBranch className="h-2.5 w-2.5" aria-hidden="true" />
                                {branch}
                              </span>
                            ))}
                            {commit.branches.length > 3 && (
                              <span className="text-[10px] text-[#777886]">
                                +{commit.branches.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>

                  {showProject && (
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      {project ? (
                        <Link
                          to={`/projects/${project.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 font-medium text-[#191c21] hover:text-[#4d15c9] hover:underline"
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: project.color }}
                          />
                          <span>{project.name}</span>
                        </Link>
                      ) : (
                        <span className="text-[#777886]">Unknown project</span>
                      )}
                    </td>
                  )}

                  {showDeveloper && (
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      {developer ? (
                        <Link
                          to={`/developers/${developer.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-2 font-medium text-[#191c21] hover:text-[#4d15c9] hover:underline"
                        >
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                            style={{
                              backgroundColor: avatarTint(developer.color),
                              color: developer.color,
                            }}
                          >
                            {developer.initials}
                          </span>
                          <span>{developer.display_name}</span>
                        </Link>
                      ) : (
                        <span className="text-xs text-[#777886]">Unmapped author</span>
                      )}
                    </td>
                  )}

                  <td className="px-3 py-3.5 text-right font-semibold whitespace-nowrap text-[#0e6746] tabular-nums">
                    +{formatNumber(commit.added)}
                  </td>
                  <td className="px-3 py-3.5 text-right font-semibold whitespace-nowrap text-[#93000a] tabular-nums">
                    −{formatNumber(commit.removed)}
                  </td>
                  <td className="px-3 py-3.5 text-right font-bold whitespace-nowrap text-[#191c21] tabular-nums">
                    {formatNumber(commit.total_lines)}
                  </td>
                  <td className="py-3.5 pr-5 pl-3 text-right whitespace-nowrap text-[#5e5f6a] tabular-nums">
                    <div className="text-xs font-medium text-[#191c21]">{ts.date}</div>
                    <div className="text-[11px] text-[#777886]">{ts.time}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eceef7] px-5 py-3 text-xs text-[#5e5f6a]">
          <span className="tabular-nums">
            Showing <strong className="font-semibold text-[#191c21]">{rangeStart}</strong>–
            <strong className="font-semibold text-[#191c21]">{rangeEnd}</strong> of{" "}
            <strong className="font-semibold text-[#191c21]">{formatNumber(total)}</strong>{" "}
            {total === 1 ? "commit" : "commits"}
          </span>

          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="h-8 gap-1 px-2.5"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </Button>
              <span className="px-1 font-medium text-[#191c21] tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
                className="h-8 gap-1 px-2.5"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
