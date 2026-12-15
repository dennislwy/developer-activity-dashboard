import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sort direction for sortable comparison tables.
 */
export type SortDirection = "asc" | "desc";

/**
 * Props accepted by `SortableTableHead`.
 */
export interface SortableTableHeadProps<K extends string> {
  /** Column identifier passed to `onSort`. */
  column: K;
  /** Visible column heading label. */
  label: string;
  /** Currently active sort column identifier. */
  activeColumn: K;
  /** Currently active sort direction. */
  direction: SortDirection;
  /** Click handler updating the active sort column or toggling direction. */
  onSort: (column: K) => void;
  /** Horizontal alignment of the column header button (`left` or `right`). */
  align?: "left" | "right";
  /** Additional Tailwind classes applied to the `<th>` cell. */
  className?: string;
}

/**
 * Accessible sortable `<th>` header cell with ascending, descending, and neutral sort indicators.
 *
 * @param props - Column key, label, active sort state, click handler, and alignment classes.
 * @returns Styled table header cell with `aria-sort` and interactive sort trigger.
 */
export function SortableTableHead<K extends string>({
  column,
  label,
  activeColumn,
  direction,
  onSort,
  align = "right",
  className,
}: SortableTableHeadProps<K>) {
  const isActive = activeColumn === column;
  const ariaSort = isActive ? (direction === "asc" ? "ascending" : "descending") : "none";

  return (
    <th aria-sort={ariaSort} className={cn("select-none", align === "right" && "text-right", className)}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap uppercase transition-colors hover:text-[#191c21] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4d15c9]",
          align === "right" && "flex-row-reverse",
          isActive ? "text-[#4d15c9]" : "text-[#777886]",
        )}
      >
        <span>{label}</span>
        {isActive ? (
          direction === "asc" ? (
            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}
