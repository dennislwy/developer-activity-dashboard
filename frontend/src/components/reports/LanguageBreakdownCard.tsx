import { useState } from "react";
import { Code2 } from "lucide-react";
import { formatNumber, formatPercent } from "@/lib/utils";
import type { AnalyticsFileInsightsResponse } from "@/types/api";
import { Skeleton } from "@/components/ui/skeleton";

const INITIAL_VISIBLE_LANGUAGES = 8;

/**
 * Props accepted by `LanguageBreakdownCard`.
 */
export interface LanguageBreakdownCardProps {
  /** File and language insights payload returned by `GET /api/v1/analytics/files`. */
  data?: AnalyticsFileInsightsResponse;
  /** Whether the file insights query is currently loading. */
  isLoading?: boolean;
  /** Optional card title override. */
  title?: string;
  /** Optional card subtitle override. */
  subtitle?: string;
}

/**
 * Displays a proportional language/file-type bar and ranked language breakdown derived
 * from non-excluded indexed `commit_files` records.
 *
 * @param props - File insights payload, loading flag, and optional title/subtitle overrides.
 * @returns Styled language breakdown card.
 */
export function LanguageBreakdownCard({
  data,
  isLoading = false,
  title = "Language & file-type breakdown",
  subtitle = "Non-excluded lines changed grouped by file type",
}: LanguageBreakdownCardProps) {
  const [expanded, setExpanded] = useState(false);

  const languages = data?.languages ?? [];
  const visibleLanguages = expanded ? languages : languages.slice(0, INITIAL_VISIBLE_LANGUAGES);
  const hiddenCount = Math.max(0, languages.length - INITIAL_VISIBLE_LANGUAGES);
  const partiallyIndexed =
    data !== undefined && data.total_commits > 0 && data.indexed_commits < data.total_commits;

  return (
    <section className="surface-card flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">{title}</h2>
            {!isLoading && languages.length > 0 && (
              <span className="rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[11px] font-semibold text-[#4d15c9] tabular-nums">
                {languages.length} {languages.length === 1 ? "type" : "types"}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#5e5f6a]">{subtitle}</p>
        </div>

        {partiallyIndexed && data && (
          <span className="rounded-full bg-[#f8f8fd] px-2.5 py-1 text-[11px] font-medium text-[#5e5f6a] tabular-nums">
            {formatNumber(data.indexed_commits)} of {formatNumber(data.total_commits)} commits
            indexed
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-3 w-full rounded-full" />
          {Array.from({ length: 5 }, (_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      ) : languages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] px-6 py-10 text-center">
          <Code2 className="h-6 w-6 text-[#777886]/70" aria-hidden="true" />
          <p className="text-sm font-medium text-[#191c21]">No file-level breakdown available</p>
          <p className="max-w-xs text-xs text-[#5e5f6a]">
            Language analytics appear once commits have per-file diffs indexed in the selected
            range.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            role="img"
            aria-label="Language distribution bar"
            className="flex h-3 w-full overflow-hidden rounded-full bg-[#eceef7]"
          >
            {languages.map((lang) => (
              <div
                key={lang.language}
                title={`${lang.language}: ${formatPercent(lang.share_percent)}% (${formatNumber(lang.total_lines)} lines)`}
                style={{
                  width: `${Math.max(lang.share_percent, 0.6)}%`,
                  backgroundColor: lang.color,
                }}
                className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
              />
            ))}
          </div>

          <ul className="space-y-2.5">
            {visibleLanguages.map((lang) => (
              <li
                key={lang.language}
                className="rounded-xl border border-[#f0f1f8] bg-[#fafafe] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: lang.color }}
                    />
                    <span className="truncate text-xs font-semibold text-[#191c21]">
                      {lang.language}
                    </span>
                    <span className="hidden truncate font-mono text-[10px] text-[#777886] sm:inline">
                      {lang.extensions.slice(0, 3).join(", ")}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[#191c21] tabular-nums">
                    {formatPercent(lang.share_percent)}%
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5e5f6a] tabular-nums">
                  <span className="space-x-1.5">
                    <span className="font-semibold text-[#0e6746]">
                      +{formatNumber(lang.added)}
                    </span>
                    <span className="font-semibold text-[#93000a]">
                      −{formatNumber(lang.removed)}
                    </span>
                    <span>· {formatNumber(lang.total_lines)} lines</span>
                  </span>
                  <span>
                    {formatNumber(lang.files_count)} {lang.files_count === 1 ? "file" : "files"} ·{" "}
                    {formatNumber(lang.commits)} {lang.commits === 1 ? "commit" : "commits"}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="text-xs font-semibold text-[#4d15c9] hover:underline"
            >
              {expanded ? "Show fewer languages" : `Show ${hiddenCount} more`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
