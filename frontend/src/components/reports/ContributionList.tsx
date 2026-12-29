import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import type { ContributorAvatarItem } from "@/lib/contributors";
import { cn, formatNumber, formatPercent } from "@/lib/utils";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";
import { DeveloperAvatarStack } from "@/components/reports/DeveloperAvatarStack";
import { TrendDeltaBadge } from "@/components/reports/TrendDeltaBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Single ranked entry displayed inside `ContributionList`.
 */
export interface ContributionListItem {
  /** Stable entity UUID. */
  id: string;
  /** Primary display name (developer or project). */
  name: string;
  /** Optional subtitle (role or repository path). */
  subtitle?: string;
  /** Optional avatar initials (when rendered for developers). */
  initials?: string;
  /** Optional custom developer avatar URL (falls back to initials when absent). */
  avatarUrl?: string | null;
  /** Fixed entity colour used for the bar and badge. */
  color: string;
  /** Lines added. */
  added: number;
  /** Lines removed. */
  removed: number;
  /** Combined lines changed (`added + removed`). */
  totalLines: number;
  /** Commit count. */
  commits: number;
  /** Percentage share of total lines (0–100). */
  sharePercent: number;
  /** Optional period-over-period line diff (`current - previous`). */
  deltaDiff?: number;
  /** Optional period-over-period percentage delta (`null` when newly active). */
  deltaPercent?: number | null;
  /** Optional previous period total lines for tooltip context. */
  previousTotalLines?: number;
  /** Optional ordered active contributors shown as a compact avatar stack after lines changed. */
  contributors?: ContributorAvatarItem[];
  /** Target route path when clicking the row. */
  to: string;
}

/**
 * Props accepted by `ContributionList`.
 */
export interface ContributionListProps {
  /** Card title. */
  title: string;
  /** Card subtitle. */
  subtitle: string;
  /** Ranked contribution entries. */
  items: ContributionListItem[];
  /** Whether data is currently loading. */
  isLoading?: boolean;
  /** Message displayed when the list is empty. */
  emptyMessage?: string;
  /** Card layout: stacked single-column `"list"` (default) or multi-column `"grid"`. */
  layout?: "list" | "grid";
  /** Show an inline search input in the card header. */
  searchable?: boolean;
  /** Placeholder text for the inline search input. */
  searchPlaceholder?: string;
  /** Optional page size; enables Previous/Next pagination when filtered items exceed this count. */
  pageSize?: number;
  /** Optional singular/plural item labels rendered in a header count badge. */
  itemLabel?: { singular: string; plural: string };
}

/**
 * Ranked contribution breakdown card with horizontal colour-coded share bars and drill-down links.
 *
 * @param props - Card title, subtitle, ranked items, layout, search/pagination options, and loading flag.
 * @returns Styled contribution list or grid card.
 */
export function ContributionList({
  title,
  subtitle,
  items,
  isLoading = false,
  emptyMessage = "No contributions recorded in the selected range.",
  layout = "list",
  searchable = false,
  searchPlaceholder = "Search…",
  pageSize,
  itemLabel,
}: ContributionListProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const visibleItems = useMemo(() => items.filter((item) => item.commits > 0), [items]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!searchable || !query) {
      return visibleItems;
    }
    return visibleItems.filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        (item.subtitle?.toLowerCase().includes(query) ?? false),
    );
  }, [visibleItems, searchQuery, searchable]);

  const effectivePageSize = pageSize && pageSize > 0 ? pageSize : null;
  const totalPages = effectivePageSize
    ? Math.max(1, Math.ceil(filteredItems.length / effectivePageSize))
    : 1;
  const currentPage = Math.min(page, totalPages);

  const displayedItems = useMemo(() => {
    if (!effectivePageSize) {
      return filteredItems;
    }
    const start = (currentPage - 1) * effectivePageSize;
    return filteredItems.slice(start, start + effectivePageSize);
  }, [filteredItems, effectivePageSize, currentPage]);

  const isGrid = layout === "grid";
  const mdGridRows = Math.max(1, Math.ceil(displayedItems.length / 2));
  const xlGridRows = Math.max(1, Math.ceil(displayedItems.length / 3));
  const showPagination = effectivePageSize !== null && filteredItems.length > effectivePageSize;
  const rangeStart = effectivePageSize ? (currentPage - 1) * effectivePageSize + 1 : 1;
  const rangeEnd = effectivePageSize
    ? Math.min(currentPage * effectivePageSize, filteredItems.length)
    : filteredItems.length;

  const countBadge =
    itemLabel && !isLoading ? (
      <span className="shrink-0 rounded-full bg-[#f2f3ff] px-2.5 py-1 text-xs font-semibold text-[#4d15c9] tabular-nums">
        {formatNumber(filteredItems.length)}{" "}
        {filteredItems.length === 1 ? itemLabel.singular : itemLabel.plural}
      </span>
    ) : null;

  const searchInput = searchable ? (
    <div className={cn("relative w-full", isGrid && "sm:w-[260px]")}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
        aria-hidden="true"
      />
      <Input
        type="search"
        aria-label={`Search ${title.toLowerCase()}`}
        placeholder={searchPlaceholder}
        value={searchQuery}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          setPage(1);
        }}
        className="h-9 pr-8 pl-9 text-xs"
      />
      {searchQuery && (
        <button
          type="button"
          aria-label={`Clear ${title.toLowerCase()} search`}
          onClick={() => {
            setSearchQuery("");
            setPage(1);
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  ) : null;

  return (
    <section className="surface-card flex flex-col p-5">
      {isGrid ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
          </div>

          {(searchInput || countBadge) && (
            <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
              {searchInput}
              {countBadge}
            </div>
          )}
        </div>
      ) : (
        <>
          <div
            className={cn(
              "flex items-start justify-between gap-3",
              searchInput ? "mb-3" : "mb-4",
            )}
          >
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
              <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
            </div>
            {countBadge}
          </div>
          {searchInput && <div className="mb-4">{searchInput}</div>}
        </>
      )}

      {isLoading ? (
        <div
          className={cn(
            isGrid ? "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" : "space-y-4",
          )}
        >
          {Array.from({ length: isGrid ? 6 : 4 }, (_, idx) => (
            <div key={idx} className="space-y-2 rounded-xl border border-[#f0f1f8] p-3">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-10" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-3 w-44" />
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] px-6 py-12 text-center text-sm text-[#5e5f6a]">
          {emptyMessage}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] px-6 py-10 text-center text-sm text-[#5e5f6a]">
          <span>No results match &ldquo;{searchQuery.trim()}&rdquo;.</span>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setPage(1);
            }}
            className="text-xs font-semibold text-[#4d15c9] hover:underline"
          >
            Clear search
          </button>
        </div>
      ) : (
        <>
          <ul
            style={
              isGrid
                ? ({
                    "--grid-rows-md": mdGridRows,
                    "--grid-rows-xl": xlGridRows,
                  } as CSSProperties)
                : undefined
            }
            className={cn(
              isGrid
                ? "grid grid-cols-1 gap-3 md:grid-flow-col md:grid-cols-2 md:grid-rows-[repeat(var(--grid-rows-md),minmax(0,1fr))] xl:grid-cols-3 xl:grid-rows-[repeat(var(--grid-rows-xl),minmax(0,1fr))]"
                : "space-y-3",
            )}
          >
            {displayedItems.map((item) => {
              const pctLabel = formatPercent(item.sharePercent);
              const barWidth = Math.min(
                100,
                Math.max(
                  Number.isFinite(item.sharePercent) ? item.sharePercent : 0,
                  item.totalLines > 0 ? 1 : 0,
                ),
              );
              return (
                <li key={item.id} className="min-w-0">
                  <Link
                    to={item.to}
                    className={cn(
                      "group block h-full rounded-xl border transition-colors hover:border-[#d9d2f7] hover:bg-[#f8f8fd]",
                      isGrid
                        ? "border-[#eceef7] bg-[#fafafe] p-3"
                        : "border-transparent p-2.5",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {item.initials ? (
                          <DeveloperAvatar
                            name={item.name}
                            initials={item.initials}
                            color={item.color}
                            avatarUrl={item.avatarUrl}
                            className="h-8 w-8 text-xs"
                          />
                        ) : (
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 truncate text-sm font-semibold text-[#191c21] group-hover:text-[#4d15c9]">
                            <span className="truncate">{item.name}</span>
                            <ChevronRight
                              className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                              aria-hidden="true"
                            />
                          </div>
                          {item.subtitle && (
                            <div className="truncate text-[11px] text-[#777886]">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-right tabular-nums">
                        {item.deltaDiff !== undefined && (
                          <TrendDeltaBadge
                            diff={item.deltaDiff}
                            percent={item.deltaPercent ?? null}
                            previousValue={item.previousTotalLines}
                            compact
                          />
                        )}
                        <span className="text-sm font-bold text-[#191c21]">{pctLabel}%</span>
                      </div>
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#eceef7]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5e5f6a] tabular-nums">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="space-x-2">
                          <span className="font-semibold text-[#0e6746]">
                            +{formatNumber(item.added)}
                          </span>
                          <span className="font-semibold text-[#93000a]">
                            −{formatNumber(item.removed)}
                          </span>
                          <span>· {formatNumber(item.totalLines)} lines</span>
                        </span>
                        {item.contributors && item.contributors.length > 0 && (
                          <DeveloperAvatarStack
                            contributors={item.contributors}
                            maxVisible={4}
                            size="sm"
                            interactive={false}
                          />
                        )}
                      </div>
                      <span>
                        {formatNumber(item.commits)} {item.commits === 1 ? "commit" : "commits"}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          {showPagination && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#f0f1f8] pt-3 text-xs text-[#5e5f6a]">
              <span className="tabular-nums">
                Showing {formatNumber(rangeStart)}–{formatNumber(rangeEnd)} of{" "}
                {formatNumber(filteredItems.length)}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                  className="h-8 gap-1 px-2.5"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <span className="px-1 font-medium text-[#191c21] tabular-nums">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                  className="h-8 gap-1 px-2.5"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
