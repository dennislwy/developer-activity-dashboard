import { Link } from "react-router-dom";
import type { ContributorAvatarItem } from "@/lib/contributors";
import { formatNumber } from "@/lib/utils";
import { DeveloperAvatar } from "@/components/reports/DeveloperAvatar";

/**
 * Props accepted by `DeveloperAvatarStack`.
 */
export interface DeveloperAvatarStackProps {
  /** Ordered list of contributing developers (highest contributor first). */
  contributors: ContributorAvatarItem[];
  /** Fallback numeric count shown before breakdown loads or when authors are unmapped. */
  fallbackCount?: number;
  /** Maximum visible avatars before collapsing into a `+N` overflow badge (defaults to `4`). */
  maxVisible?: number;
  /** CSS variable or colour used for the ring separating overlapping circles. */
  ringColor?: string;
  /** Avatar circle size (`md` for tables, `sm` for compact card footers). */
  size?: "sm" | "md";
  /** Render interactive developer links (`true` by default; set `false` inside card `<Link>`s). */
  interactive?: boolean;
}

/**
 * Compact overlapping developer avatar stack with hover tooltips, `+N` overflow indicator,
 * and optional direct drill-down links to `/developers/:developerId`.
 *
 * @param props - Contributor list, fallback count, and optional display limits.
 * @returns Overlapping avatar stack or numeric fallback span.
 */
export function DeveloperAvatarStack({
  contributors,
  fallbackCount = 0,
  maxVisible = 4,
  ringColor = "var(--lowest)",
  size = "md",
  interactive = true,
}: DeveloperAvatarStackProps) {
  if (contributors.length === 0) {
    return (
      <span className="text-xs text-[#777886] tabular-nums">
        {fallbackCount > 0 ? formatNumber(fallbackCount) : "—"}
      </span>
    );
  }

  const visible = contributors.slice(0, maxVisible);
  const overflow = contributors.slice(maxVisible);
  const avatarSizeClass = size === "sm" ? "h-5 w-5 text-[9px]" : "h-7 w-7 text-[10px]";

  return (
    <div
      className="inline-flex items-center justify-end -space-x-1.5"
      aria-label={`${contributors.length} active ${contributors.length === 1 ? "developer" : "developers"}`}
    >
      {visible.map(({ developer, totalLines, commits }) => {
        const tooltip = `${developer.display_name} — ${formatNumber(totalLines)} lines (${commits} ${commits === 1 ? "commit" : "commits"})`;
        const avatar = (
          <DeveloperAvatar
            name={developer.display_name}
            initials={developer.initials}
            color={developer.color}
            avatarUrl={developer.avatar_url}
            className={avatarSizeClass}
            style={{ boxShadow: `0 0 0 2px ${ringColor}` }}
          />
        );
        if (!interactive) {
          return (
            <span
              key={developer.id}
              title={tooltip}
              aria-label={developer.display_name}
              className="relative inline-flex rounded-full"
            >
              {avatar}
            </span>
          );
        }
        return (
          <Link
            key={developer.id}
            to={`/developers/${developer.id}`}
            title={tooltip}
            aria-label={developer.display_name}
            className="relative inline-flex rounded-full transition-transform hover:z-10 hover:scale-110"
          >
            {avatar}
          </Link>
        );
      })}
      {overflow.length > 0 && (
        <span
          title={overflow.map((entry) => entry.developer.display_name).join(", ")}
          className={`relative inline-flex ${avatarSizeClass} items-center justify-center rounded-full bg-[#eceef7] font-bold text-[#5e5f6a] tabular-nums`}
          style={{ boxShadow: `0 0 0 2px ${ringColor}` }}
        >
          +{overflow.length}
        </span>
      )}
    </div>
  );
}
