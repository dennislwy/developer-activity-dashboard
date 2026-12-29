import { GitCommitHorizontal, Layers, MinusCircle, PlusCircle } from "lucide-react";
import { formatNumber } from "@/lib/utils";
import type { AnalyticsSummaryComparison, AnalyticsTotals } from "@/types/api";
import { TrendDeltaBadge } from "@/components/reports/TrendDeltaBadge";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Props accepted by `KpiGrid`.
 */
export interface KpiGridProps {
  /** Aggregate KPI totals returned by `GET /api/v1/analytics/summary`. */
  totals?: AnalyticsTotals;
  /** Optional prior-period comparison payload returned alongside summary totals. */
  comparison?: AnalyticsSummaryComparison | null;
  /** Whether the summary query is currently loading. */
  isLoading?: boolean;
  /** Optional custom caption shown on the Commits card. */
  commitsCaption?: string;
}

/**
 * Four-card executive KPI summary grid displaying total lines, additions, removals, commits,
 * and optional period-over-period trend deltas.
 *
 * @param props - Analytics totals, optional comparison deltas, loading flag, and caption override.
 * @returns Responsive four-column KPI card grid.
 */
export function KpiGrid({
  totals,
  comparison,
  isLoading = false,
  commitsCaption,
}: KpiGridProps) {
  if (isLoading && !totals) {
    return (
      <section aria-label="Key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="surface-card p-5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="mt-3 h-8 w-24" />
            <Skeleton className="mt-2.5 h-3 w-36" />
          </div>
        ))}
      </section>
    );
  }

  const totalLines = totals?.total_lines ?? 0;
  const added = totals?.added ?? 0;
  const removed = totals?.removed ?? 0;
  const commits = totals?.commits ?? 0;
  const activeProjects = totals?.active_projects ?? 0;
  const activeDevelopers = totals?.active_developers ?? 0;

  const defaultCommitsNote = `${activeProjects} active ${activeProjects === 1 ? "project" : "projects"} · ${activeDevelopers} active ${activeDevelopers === 1 ? "developer" : "developers"}`;
  const periodLabel = comparison
    ? `vs prev ${comparison.period_days}${comparison.period_days === 1 ? " day" : "d"}`
    : undefined;
  const deltas = comparison?.deltas;

  return (
    <section aria-label="Key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <article className="surface-card p-5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
            Total lines changed
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f2f3ff] text-[#4d15c9]">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#191c21] tabular-nums">
          {formatNumber(totalLines)}
        </div>
        {deltas && (
          <div className="mt-1.5">
            <TrendDeltaBadge
              diff={deltas.total_lines.diff}
              percent={deltas.total_lines.percent}
              previousValue={deltas.total_lines.previous}
              periodLabel={periodLabel}
            />
          </div>
        )}
        <p className="mt-1.5 text-xs text-[#777886]">Combined additions and deletions</p>
      </article>

      <article className="surface-card p-5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
            Lines added
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e6f5ee] text-[#0e6746]">
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#0e6746] tabular-nums">
          +{formatNumber(added)}
        </div>
        {deltas && (
          <div className="mt-1.5">
            <TrendDeltaBadge
              diff={deltas.added.diff}
              percent={deltas.added.percent}
              previousValue={deltas.added.previous}
              periodLabel={periodLabel}
            />
          </div>
        )}
        <p className="mt-1.5 text-xs text-[#777886]">
          {totalLines > 0
            ? `${Math.round((added / totalLines) * 100)}% of total line volume`
            : "No line additions in range"}
        </p>
      </article>

      <article className="surface-card p-5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
            Lines removed
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ffdad6]/70 text-[#93000a]">
            <MinusCircle className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#93000a] tabular-nums">
          −{formatNumber(removed)}
        </div>
        {deltas && (
          <div className="mt-1.5">
            <TrendDeltaBadge
              diff={deltas.removed.diff}
              percent={deltas.removed.percent}
              previousValue={deltas.removed.previous}
              periodLabel={periodLabel}
            />
          </div>
        )}
        <p className="mt-1.5 text-xs text-[#777886]">
          {totalLines > 0
            ? `${Math.round((removed / totalLines) * 100)}% of total line volume`
            : "No line removals in range"}
        </p>
      </article>

      <article className="surface-card p-5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold tracking-[0.04em] text-[#5e5f6a] uppercase">
            Commits
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f2f3ff] text-[#603fe1]">
            <GitCommitHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] text-[#191c21] tabular-nums">
          {formatNumber(commits)}
        </div>
        {deltas && (
          <div className="mt-1.5">
            <TrendDeltaBadge
              diff={deltas.commits.diff}
              percent={deltas.commits.percent}
              previousValue={deltas.commits.previous}
              periodLabel={periodLabel}
            />
          </div>
        )}
        <p className="mt-1.5 text-xs text-[#777886]">{commitsCaption ?? defaultCommitsNote}</p>
      </article>
    </section>
  );
}
