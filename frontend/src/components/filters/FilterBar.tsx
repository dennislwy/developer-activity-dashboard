import { useMemo, useState } from "react";
import { Check, Link2, RotateCcw, X } from "lucide-react";
import { useFilters } from "@/context/FilterContext";
import { useProjectGroups } from "@/hooks/useCatalog";
import { formatSummaryDate } from "@/lib/dates";
import {
  extractNamespacePath,
  findCommonRootSegment,
  resolveProjectGroupMeta,
} from "@/lib/projectGroups";
import { formatNumber, formatTimestampParts } from "@/lib/utils";
import type { Developer, Project } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { DateRangePicker } from "@/components/filters/DateRangePicker";
import { MultiSelectFilter } from "@/components/filters/MultiSelectFilter";

const COMMIT_SIZE_CAP_PRESETS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "All commit sizes" },
  { value: "500", label: "≤ 500 lines / commit" },
  { value: "1000", label: "≤ 1,000 lines / commit" },
  { value: "2000", label: "≤ 2,000 lines / commit" },
  { value: "5000", label: "≤ 5,000 lines / commit" },
];

/**
 * Props accepted by `FilterBar`.
 */
export interface FilterBarProps {
  /** Active developers loaded from the catalog. */
  developers: Developer[];
  /** Active projects loaded from the catalog. */
  projects: Project[];
  /** Optional locked project name when viewing a single Project detail page. */
  lockedProjectName?: string;
  /** Optional locked developer name when viewing a single Developer detail page. */
  lockedDeveloperName?: string;
  /** Latest data freshness ISO timestamp returned by `/analytics/summary`. */
  dataAsOf?: string | null;
}

/**
 * Shared filter card controlling date range, developers, projects, commit-size outlier cap,
 * and shareable report links across reporting views.
 *
 * @param props - Catalog collections, optional detail-view locks, and freshness timestamp.
 * @returns Styled filter surface card with summary footer.
 */
export function FilterBar({
  developers,
  projects,
  lockedProjectName,
  lockedDeveloperName,
  dataAsOf,
}: FilterBarProps) {
  const {
    from,
    to,
    maxCommitLines,
    setDateRange,
    setSelectedDeveloperIds,
    setSelectedProjectIds,
    setMaxCommitLines,
    resetFilters,
    getEffectiveDeveloperIds,
    getEffectiveProjectIds,
    buildShareUrl,
  } = useFilters();

  const [copiedLink, setCopiedLink] = useState(false);

  const allDeveloperIds = developers.map((d) => d.id);
  const allProjectIds = projects.map((p) => p.id);
  const effectiveDeveloperIds = getEffectiveDeveloperIds(allDeveloperIds);
  const effectiveProjectIds = getEffectiveProjectIds(allProjectIds);

  const projectGroupsQuery = useProjectGroups();
  const syncedGroups = useMemo(() => projectGroupsQuery.data ?? [], [projectGroupsQuery.data]);
  const commonRoot = useMemo(
    () => findCommonRootSegment(projects.map((p) => extractNamespacePath(p.repository_path))),
    [projects],
  );

  const developerOptions = developers.map((dev) => ({
    id: dev.id,
    label: dev.display_name,
    color: dev.color,
    subtitle: dev.role,
  }));

  const projectOptions = useMemo(
    () =>
      projects.map((proj) => {
        const groupMeta = resolveProjectGroupMeta(proj, syncedGroups, commonRoot);
        return {
          id: proj.id,
          label: proj.name,
          color: proj.color,
          subtitle: proj.repository_path,
          groupKey: groupMeta.fullPath.toLowerCase(),
          groupLabel: groupMeta.shortPath,
        };
      }),
    [projects, syncedGroups, commonRoot],
  );

  const freshness = dataAsOf ? formatTimestampParts(dataAsOf) : null;

  const hasCustomCap =
    maxCommitLines !== null &&
    !COMMIT_SIZE_CAP_PRESETS.some((preset) => preset.value === String(maxCommitLines));

  async function handleCopyShareLink() {
    const shareUrl = buildShareUrl();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  }

  return (
    <section aria-label="Report filters" className="surface-card p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(240px,1.25fr)_1fr_1fr_minmax(175px,0.85fr)_auto] lg:items-end">
        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
            Date range
          </span>
          <DateRangePicker from={from} to={to} onChange={setDateRange} />
        </div>

        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
            Developers
          </span>
          <MultiSelectFilter
            label="Developers"
            allLabel="All developers"
            options={developerOptions}
            selectedIds={effectiveDeveloperIds}
            onChange={setSelectedDeveloperIds}
            lockedLabel={lockedDeveloperName}
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
            Projects
          </span>
          <MultiSelectFilter
            label="Projects"
            allLabel="All projects"
            options={projectOptions}
            selectedIds={effectiveProjectIds}
            onChange={setSelectedProjectIds}
            lockedLabel={lockedProjectName}
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
            Outlier cap
          </span>
          <Select
            aria-label="Filter commits by maximum line size"
            value={maxCommitLines !== null ? String(maxCommitLines) : ""}
            onChange={(e) => {
              const raw = e.target.value;
              setMaxCommitLines(raw ? Number.parseInt(raw, 10) : null);
            }}
            className="h-10 text-[13px]"
          >
            {COMMIT_SIZE_CAP_PRESETS.map((preset) => (
              <option key={preset.value || "all"} value={preset.value}>
                {preset.label}
              </option>
            ))}
            {hasCustomCap && maxCommitLines !== null && (
              <option value={String(maxCommitLines)}>
                ≤ {formatNumber(maxCommitLines)} lines / commit
              </option>
            )}
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleCopyShareLink()}
            title="Copy shareable link with active filters"
            className="h-10 gap-1.5 px-3 text-[13px]"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#0e6746]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Share
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={resetFilters}
            className="h-10 gap-1.5 px-3 text-[13px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#f0f1f8] pt-2.5 text-xs text-[#5e5f6a]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            Showing{" "}
            <strong className="font-semibold text-[#191c21]">
              {formatSummaryDate(from)} – {formatSummaryDate(to)}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {lockedDeveloperName
              ? `Developer: ${lockedDeveloperName}`
              : `${effectiveDeveloperIds.length} of ${developers.length} developers`}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {lockedProjectName
              ? `Project: ${lockedProjectName}`
              : `${effectiveProjectIds.length} of ${projects.length} projects`}
          </span>
          {maxCommitLines !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[11px] font-semibold text-[#4d15c9]">
                Outlier cap ≤ {formatNumber(maxCommitLines)} lines
                <button
                  type="button"
                  aria-label="Clear outlier cap"
                  onClick={() => setMaxCommitLines(null)}
                  className="rounded-full p-0.5 hover:bg-[#dfe0ff]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            </>
          )}
        </div>

        {freshness && dataAsOf && (
          <span className="text-[11px] text-[#777886]">
            Data as of {freshness.date} · {freshness.time}
          </span>
        )}
      </div>
    </section>
  );
}
