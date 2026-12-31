import { useMemo, useState } from "react";
import { FileCode2, Flame, FolderTree, Search, X } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import type { ContributorAvatarItem } from "@/lib/contributors";
import type {
  AnalyticsFileInsightsResponse,
  Developer,
  HotspotContributorItem,
} from "@/types/api";
import { DeveloperAvatarStack } from "@/components/reports/DeveloperAvatarStack";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type HotspotTab = "files" | "directories";
type HotspotSort = "lines" | "commits";

function resolveHotspotContributors(
  contributors: HotspotContributorItem[] | undefined,
  developersById?: Record<string, Developer>,
): ContributorAvatarItem[] {
  if (!contributors || !developersById) {
    return [];
  }
  const items: ContributorAvatarItem[] = [];
  for (const entry of contributors) {
    const developer = developersById[entry.developer_id];
    if (!developer) {
      continue;
    }
    items.push({
      developer,
      totalLines: entry.total_lines,
      commits: entry.commits,
    });
  }
  return items;
}

/**
 * Props accepted by `HotspotsCard`.
 */
export interface HotspotsCardProps {
  /** File and directory hotspot payload returned by `GET /api/v1/analytics/files`. */
  data?: AnalyticsFileInsightsResponse;
  /** Developer lookup map used to render overlapping contributor avatar stacks in the Devs column. */
  developersById?: Record<string, Developer>;
  /** Whether the file insights query is currently loading. */
  isLoading?: boolean;
  /** Whether to show the Project column (useful on group or multi-project views). */
  showProject?: boolean;
  /** Optional card title override. */
  title?: string;
}

/**
 * Displays top changed files and directories (code churn hotspots) with search,
 * contributor avatar stacks, and lines-vs-commits sorting.
 *
 * @param props - File insights payload, developer catalog map, loading state, and display options.
 * @returns Styled hotspots card with Top files / Top folders tabs.
 */
export function HotspotsCard({
  data,
  developersById,
  isLoading = false,
  showProject = false,
  title = "Code hotspots",
}: HotspotsCardProps) {
  const [tab, setTab] = useState<HotspotTab>("files");
  const [sortBy, setSortBy] = useState<HotspotSort>("lines");
  const [query, setQuery] = useState("");

  const filteredFiles = useMemo(() => {
    const raw = data?.hotspots ?? [];
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? raw.filter(
          (item) =>
            item.file_path.toLowerCase().includes(needle) ||
            item.language.toLowerCase().includes(needle) ||
            item.project_name.toLowerCase().includes(needle),
        )
      : raw;
    return [...matched].sort((a, b) =>
      sortBy === "commits"
        ? b.commits - a.commits || b.total_lines - a.total_lines
        : b.total_lines - a.total_lines || b.commits - a.commits,
    );
  }, [data?.hotspots, query, sortBy]);

  const filteredDirs = useMemo(() => {
    const raw = data?.directories ?? [];
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? raw.filter(
          (item) =>
            item.directory.toLowerCase().includes(needle) ||
            item.project_name.toLowerCase().includes(needle),
        )
      : raw;
    return [...matched].sort((a, b) =>
      sortBy === "commits"
        ? b.commits - a.commits || b.total_lines - a.total_lines
        : b.total_lines - a.total_lines || b.commits - a.commits,
    );
  }, [data?.directories, query, sortBy]);

  const hasData = (data?.hotspots?.length ?? 0) > 0 || (data?.directories?.length ?? 0) > 0;

  return (
    <section className="surface-card overflow-hidden">
      <div className="space-y-3 border-b border-[#eceef7] px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-[#4d15c9]" aria-hidden="true" />
              <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
            </div>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Most heavily or frequently changed non-excluded files and folders
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Hotspot granularity"
              className="inline-flex rounded-lg border border-[#d6d7e4] bg-white p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "files"}
                onClick={() => setTab("files")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors",
                  tab === "files"
                    ? "bg-[#f2f3ff] text-[#4d15c9]"
                    : "text-[#5e5f6a] hover:text-[#191c21]",
                )}
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                Top files
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "directories"}
                onClick={() => setTab("directories")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors",
                  tab === "directories"
                    ? "bg-[#f2f3ff] text-[#4d15c9]"
                    : "text-[#5e5f6a] hover:text-[#191c21]",
                )}
              >
                <FolderTree className="h-3.5 w-3.5" aria-hidden="true" />
                Top folders
              </button>
            </div>

            <div
              role="group"
              aria-label="Sort hotspots by"
              className="inline-flex rounded-lg border border-[#d6d7e4] bg-white p-0.5"
            >
              <button
                type="button"
                aria-pressed={sortBy === "lines"}
                onClick={() => setSortBy("lines")}
                className={cn(
                  "h-7 rounded-md px-2.5 text-xs font-semibold transition-colors",
                  sortBy === "lines"
                    ? "bg-[#f2f3ff] text-[#4d15c9]"
                    : "text-[#5e5f6a] hover:text-[#191c21]",
                )}
              >
                By lines
              </button>
              <button
                type="button"
                aria-pressed={sortBy === "commits"}
                onClick={() => setSortBy("commits")}
                className={cn(
                  "h-7 rounded-md px-2.5 text-xs font-semibold transition-colors",
                  sortBy === "commits"
                    ? "bg-[#f2f3ff] text-[#4d15c9]"
                    : "text-[#5e5f6a] hover:text-[#191c21]",
                )}
              >
                By commits
              </button>
            </div>
          </div>
        </div>

        {hasData && (
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#777886]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Filter hotspots"
              placeholder={tab === "files" ? "Filter by file path or language…" : "Filter folders…"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 pr-8 pl-8 text-xs"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear hotspot filter"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3 p-5">
          {Array.from({ length: 5 }, (_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-4 w-28" />
            </div>
          ))}
        </div>
      ) : !hasData ? (
        <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
          No file-level hotspot data indexed in the selected range.
        </div>
      ) : tab === "files" ? (
        filteredFiles.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
            No files match &ldquo;{query.trim()}&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  <th className="px-4 py-2.5">File path</th>
                  {showProject && <th className="px-4 py-2.5">Repository</th>}
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5 text-right">Commits</th>
                  <th className="px-4 py-2.5 text-right">Devs</th>
                  <th className="px-4 py-2.5 text-right">Added / Removed</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {filteredFiles.map((item) => (
                  <tr
                    key={`${item.project_id}:${item.file_path}`}
                    className="transition-colors hover:bg-[#f8f8fd]"
                  >
                    <td className="max-w-[340px] px-4 py-2.5 font-mono text-[11px] text-[#191c21]">
                      <div className="truncate" title={item.file_path}>
                        {item.file_path}
                      </div>
                    </td>
                    {showProject && (
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-[#5e5f6a]">
                        {item.project_name}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f8f8fd] px-2 py-0.5 text-[11px] font-medium text-[#191c21]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.language_color }}
                        />
                        {item.language}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-[#191c21] tabular-nums">
                      {formatNumber(item.commits)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <DeveloperAvatarStack
                        contributors={resolveHotspotContributors(item.contributors, developersById)}
                        fallbackCount={item.active_developers}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                      <span className="font-semibold text-[#0e6746]">
                        +{formatNumber(item.added)}
                      </span>{" "}
                      <span className="font-semibold text-[#93000a]">
                        −{formatNumber(item.removed)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold text-[#191c21] tabular-nums">
                      {formatNumber(item.total_lines)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredDirs.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-[#5e5f6a]">
          No folders match &ldquo;{query.trim()}&rdquo;.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                <th className="px-4 py-2.5">Directory</th>
                {showProject && <th className="px-4 py-2.5">Repository</th>}
                <th className="px-4 py-2.5 text-right">Files</th>
                <th className="px-4 py-2.5 text-right">Commits</th>
                <th className="px-4 py-2.5 text-right">Devs</th>
                <th className="px-4 py-2.5 text-right">Added / Removed</th>
                <th className="px-4 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f1f8]">
              {filteredDirs.map((dir) => (
                <tr
                  key={`${dir.project_id}:${dir.directory}`}
                  className="transition-colors hover:bg-[#f8f8fd]"
                >
                  <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-[#191c21]">
                    {dir.directory}
                  </td>
                  {showProject && (
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium text-[#5e5f6a]">
                      {dir.project_name}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-[#5e5f6a] tabular-nums">
                    {formatNumber(dir.files_count)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-[#191c21] tabular-nums">
                    {formatNumber(dir.commits)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right">
                    <DeveloperAvatarStack
                      contributors={resolveHotspotContributors(dir.contributors, developersById)}
                      fallbackCount={dir.active_developers ?? 0}
                    />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                    <span className="font-semibold text-[#0e6746]">
                      +{formatNumber(dir.added)}
                    </span>{" "}
                    <span className="font-semibold text-[#93000a]">
                      −{formatNumber(dir.removed)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold text-[#191c21] tabular-nums">
                    {formatNumber(dir.total_lines)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
