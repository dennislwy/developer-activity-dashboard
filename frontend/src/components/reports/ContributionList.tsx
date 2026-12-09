import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import type { ContributorAvatarItem } from "@/lib/contributors";
import { formatNumber, formatPercent } from "@/lib/utils";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";
import { DeveloperAvatarStack } from "@/components/reports/DeveloperAvatarStack";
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
}

/**
 * Ranked contribution breakdown card with horizontal colour-coded share bars and drill-down links.
 *
 * @param props - Card title, subtitle, ranked items, loading flag, and empty message.
 * @returns Styled contribution list card.
 */
export function ContributionList({
  title,
  subtitle,
  items,
  isLoading = false,
  emptyMessage = "No contributions recorded in the selected range.",
}: ContributionListProps) {
  const visibleItems = items.filter((item) => item.commits > 0);

  return (
    <section className="surface-card flex flex-col p-5">
      <div className="mb-4">
        <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
        <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }, (_, idx) => (
            <div key={idx} className="space-y-2">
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
      ) : (
        <ul className="space-y-3">
          {visibleItems.map((item) => {
            const pctLabel = formatPercent(item.sharePercent);
            const barWidth = Math.min(
              100,
              Math.max(Number.isFinite(item.sharePercent) ? item.sharePercent : 0, item.totalLines > 0 ? 1 : 0),
            );
            return (
              <li key={item.id}>
                <Link
                  to={item.to}
                  className="group block rounded-xl border border-transparent p-2.5 transition-colors hover:border-[#d9d2f7] hover:bg-[#f8f8fd]"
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
                          <div className="truncate text-[11px] text-[#777886]">{item.subtitle}</div>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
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
      )}
    </section>
  );
}
