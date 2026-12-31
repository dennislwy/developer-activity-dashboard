import { BarChart3, Filter } from "lucide-react";
import { formatNumber, formatPercent } from "@/lib/utils";
import type { AnalyticsCommitInsightsResponse } from "@/types/api";
import { Skeleton } from "@/components/ui/skeleton";

const BUCKET_COLORS: Record<string, string> = {
  xs: "#0e8a6d",
  s: "#2f6fed",
  m: "#4d15c9",
  l: "#d97706",
  xl: "#be185d",
};

/**
 * Props accepted by `CommitInsightsCard`.
 */
export interface CommitInsightsCardProps {
  /** Commit size and churn analytics payload from `GET /api/v1/analytics/commit-insights`. */
  data?: AnalyticsCommitInsightsResponse;
  /** Whether the commit insights query is currently loading. */
  isLoading?: boolean;
  /** Optional card title override. */
  title?: string;
}

/**
 * Displays commit size distribution (`XS`–`XL`), percentile metrics (`Avg`, `Median`, `P90`),
 * additions-vs-deletions churn balance, and active outlier-exclusion feedback.
 *
 * @param props - Commit insights response, loading flag, and optional title override.
 * @returns Styled commit size and churn insights card.
 */
export function CommitInsightsCard({
  data,
  isLoading = false,
  title = "Commit size & code churn",
}: CommitInsightsCardProps) {
  const summary = data?.summary;
  const buckets = data?.size_buckets ?? [];
  const totalCommits = summary?.total_commits ?? 0;

  return (
    <section className="surface-card flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">
            Commit size spread and additions-to-deletions balance
          </p>
        </div>

        {summary && summary.outlier_commits_excluded > 0 && data?.max_commit_lines && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4e5] px-2.5 py-1 text-[11px] font-semibold text-[#9a5700] tabular-nums">
            <Filter className="h-3 w-3" aria-hidden="true" />
            {formatNumber(summary.outlier_commits_excluded)}{" "}
            {summary.outlier_commits_excluded === 1 ? "outlier" : "outliers"} &gt;{" "}
            {formatNumber(data.max_commit_lines)} lines hidden
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-14 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-3 w-full rounded-full" />
          <div className="space-y-2.5">
            {Array.from({ length: 5 }, (_, idx) => (
              <Skeleton key={idx} className="h-7 w-full rounded-lg" />
            ))}
          </div>
        </div>
      ) : !summary || totalCommits === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] px-6 py-10 text-center">
          <BarChart3 className="h-6 w-6 text-[#777886]/70" aria-hidden="true" />
          <p className="text-sm font-medium text-[#191c21]">No commits to analyze</p>
          <p className="max-w-xs text-xs text-[#5e5f6a]">
            Adjust your date range, filters, or outlier cap to inspect commit size and churn.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[#f0f1f8] bg-[#fafafe] p-3">
              <div className="text-[10px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                Avg / commit
              </div>
              <div className="mt-1 text-lg font-bold text-[#191c21] tabular-nums">
                {formatNumber(Math.round(summary.avg_lines_per_commit))}
              </div>
              <div className="text-[10px] text-[#777886]">lines changed</div>
            </div>

            <div className="rounded-xl border border-[#f0f1f8] bg-[#fafafe] p-3">
              <div className="text-[10px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                Median
              </div>
              <div className="mt-1 text-lg font-bold text-[#191c21] tabular-nums">
                {formatNumber(Math.round(summary.median_lines_per_commit))}
              </div>
              <div className="text-[10px] text-[#777886]">typical commit</div>
            </div>

            <div className="rounded-xl border border-[#f0f1f8] bg-[#fafafe] p-3">
              <div className="text-[10px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                P90 size
              </div>
              <div className="mt-1 text-lg font-bold text-[#191c21] tabular-nums">
                {formatNumber(Math.round(summary.p90_lines_per_commit))}
              </div>
              <div className="text-[10px] text-[#777886]">
                max {formatNumber(summary.max_commit_lines_observed)}
              </div>
            </div>

            <div className="rounded-xl border border-[#f0f1f8] bg-[#fafafe] p-3">
              <div className="text-[10px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                Net lines
              </div>
              <div
                className={`mt-1 text-lg font-bold tabular-nums ${
                  summary.net_lines >= 0 ? "text-[#0e6746]" : "text-[#93000a]"
                }`}
              >
                {summary.net_lines >= 0 ? "+" : "−"}
                {formatNumber(Math.abs(summary.net_lines))}
              </div>
              <div className="text-[10px] text-[#777886]">
                {summary.net_lines >= 0 ? "net growth" : "net cleanup"}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-[#0e6746]">
                Additions {formatPercent(summary.addition_ratio_percent)}%
              </span>
              <span className="text-[11px] text-[#777886]">Code churn balance</span>
              <span className="font-semibold text-[#93000a]">
                Deletions {formatPercent(summary.deletion_ratio_percent)}%
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#eceef7]">
              <div
                style={{ width: `${summary.addition_ratio_percent}%` }}
                className="h-full bg-[#0e6746] transition-all duration-300"
              />
              <div
                style={{ width: `${summary.deletion_ratio_percent}%` }}
                className="h-full bg-[#c62828] transition-all duration-300"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
              Commit size distribution
            </div>
            {buckets.map((bucket) => {
              const barWidth = bucket.commits > 0 ? Math.max(bucket.percent_commits, 2) : 0;
              return (
                <div key={bucket.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: BUCKET_COLORS[bucket.key] ?? "#4d15c9" }}
                      />
                      <span className="font-semibold text-[#191c21]">{bucket.label}</span>
                      <span className="text-[11px] text-[#777886]">{bucket.range_label}</span>
                    </div>
                    <div className="text-[11px] text-[#5e5f6a]">
                      <span className="font-semibold text-[#191c21]">
                        {formatNumber(bucket.commits)}
                      </span>{" "}
                      ({formatPercent(bucket.percent_commits)}%) ·{" "}
                      {formatNumber(bucket.total_lines)} lines
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#eceef7]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: BUCKET_COLORS[bucket.key] ?? "#4d15c9",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
