import { ArrowDownRight, ArrowUpRight, Minus, Sparkles } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";

/**
 * Props accepted by `TrendDeltaBadge`.
 */
export interface TrendDeltaBadgeProps {
  /** Absolute difference (`current - previous`). */
  diff: number;
  /** Percentage change from previous period, or `null` when previous was `0` and current `> 0`. */
  percent: number | null;
  /** Optional previous period value used for hover tooltip context. */
  previousValue?: number;
  /** Optional short label appended after the badge (for example, `vs prev 7d`). */
  periodLabel?: string;
  /** Compact rendering for list items and table cells. */
  compact?: boolean;
}

/**
 * Displays a colour-coded period-over-period trend badge (`↑ +14.2%`, `↓ −8.5%`, `New`, or `0.0%`).
 *
 * @param props - Absolute diff, optional percent change, previous value, and display density.
 * @returns Styled inline trend badge with optional period caption.
 */
export function TrendDeltaBadge({
  diff,
  percent,
  previousValue,
  periodLabel,
  compact = false,
}: TrendDeltaBadgeProps) {
  const isNew = percent === null && diff > 0;
  const isPositive = diff > 0;
  const isNegative = diff < 0;

  const badgeTone = isNew
    ? "bg-[#f2f3ff] text-[#4d15c9]"
    : isPositive
      ? "bg-[#e6f5ee] text-[#0e6746]"
      : isNegative
        ? "bg-[#ffdad6]/75 text-[#93000a]"
        : "bg-[#f0f1f8] text-[#5e5f6a]";

  const label = isNew
    ? "New"
    : percent === null
      ? "0.0%"
      : `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent).toFixed(1)}%`;

  const tooltip =
    previousValue !== undefined
      ? `Previous period: ${formatNumber(previousValue)} (${diff >= 0 ? "+" : "−"}${formatNumber(Math.abs(diff))})`
      : undefined;

  return (
    <span className="inline-flex items-center gap-1.5" title={tooltip}>
      <span
        className={cn(
          "inline-flex items-center gap-0.5 rounded-full font-semibold tabular-nums",
          compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
          badgeTone,
        )}
      >
        {isNew ? (
          <Sparkles className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} aria-hidden="true" />
        ) : isPositive ? (
          <ArrowUpRight className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} aria-hidden="true" />
        ) : isNegative ? (
          <ArrowDownRight className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} aria-hidden="true" />
        ) : (
          <Minus className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} aria-hidden="true" />
        )}
        {label}
      </span>
      {periodLabel && !compact && (
        <span className="text-[11px] text-[#777886]">{periodLabel}</span>
      )}
    </span>
  );
}
