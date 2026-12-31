import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Search, X } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useDevelopers, useProjects } from "@/hooks/useCatalog";
import { useCommits, type CommitSortColumn } from "@/hooks/useCommits";
import { useAnalyticsSummary } from "@/hooks/useAnalytics";
import type { CommitListItem } from "@/types/api";
import { FilterBar } from "@/components/filters/FilterBar";
import { CommitTable } from "@/components/reports/CommitTable";
import { CommitDetailModal } from "@/components/reports/CommitDetailModal";
import { ExportCsvButton } from "@/components/reports/ExportCsvButton";
import type { SortDirection } from "@/components/reports/SortableTableHead";
import { Input } from "@/components/ui/input";

/**
 * Commit activity route with debounced search, server-side pagination, detail modal, and CSV export.
 *
 * @returns Commit activity page wired to `GET /api/v1/commits` and `/commits/export.csv`.
 */
export function CommitsPage() {
  const { buildParams } = useFilters();
  const developersQuery = useDevelopers();
  const projectsQuery = useProjects();

  const developers = useMemo(() => developersQuery.data ?? [], [developersQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<CommitSortColumn>("committed_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedCommit, setSelectedCommit] = useState<CommitListItem | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filterParams = useMemo(
    () =>
      buildParams({
        allDeveloperIds: developers.map((d) => d.id),
        allProjectIds: projects.map((p) => p.id),
      }),
    [buildParams, developers, projects],
  );

  useEffect(() => {
    setPage(1);
  }, [
    filterParams.from,
    filterParams.to,
    filterParams.developer_ids,
    filterParams.project_ids,
    filterParams.max_commit_lines,
    debouncedQuery,
    sortBy,
    sortDir,
  ]);

  function handleSortChange(column: CommitSortColumn) {
    if (sortBy === column) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir(
        column === "commit" || column === "project" || column === "developer" ? "asc" : "desc",
      );
    }
  }

  const summaryQuery = useAnalyticsSummary(filterParams);
  const commitsQuery = useCommits({
    ...filterParams,
    q: debouncedQuery || undefined,
    page,
    page_size: 12,
    sort_by: sortBy,
    sort_dir: sortDir,
  });

  const projectsById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  );
  const developersById = useMemo(
    () => Object.fromEntries(developers.map((d) => [d.id, d])),
    [developers],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">
            Commit activity
          </h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Search, filter, inspect, and export commit history across tracked repositories.
          </p>
        </div>

        <ExportCsvButton
          params={{
            from: filterParams.from,
            to: filterParams.to,
            developer_ids: filterParams.developer_ids,
            project_ids: filterParams.project_ids,
            max_commit_lines: filterParams.max_commit_lines,
            q: debouncedQuery || undefined,
            sort_by: sortBy,
            sort_dir: sortDir,
          }}
          fallbackFilename={`commits-${filterParams.from}-to-${filterParams.to}.csv`}
        />
      </div>

      <FilterBar
        developers={developers}
        projects={projects}
        dataAsOf={summaryQuery.data?.data_as_of}
      />

      {commitsQuery.error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load commits: {commitsQuery.error.message}</span>
        </div>
      )}

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
              Commit log
            </h2>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Search by commit message, SHA, project name, or developer
            </p>
          </div>

          <div className="relative w-full sm:w-[320px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search commits"
              placeholder="Search commits, SHA, project, developer…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pr-9 pl-9"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <CommitTable
          commits={commitsQuery.data?.items ?? []}
          projectsById={projectsById}
          developersById={developersById}
          isLoading={commitsQuery.isLoading}
          page={commitsQuery.data?.page ?? page}
          pageSize={commitsQuery.data?.page_size ?? 12}
          total={commitsQuery.data?.total ?? 0}
          onPageChange={setPage}
          onSelectCommit={setSelectedCommit}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={handleSortChange}
        />
      </section>

      <CommitDetailModal
        projectId={selectedCommit?.project_id ?? null}
        sha={selectedCommit?.sha ?? null}
        onClose={() => setSelectedCommit(null)}
      />
    </div>
  );
}
