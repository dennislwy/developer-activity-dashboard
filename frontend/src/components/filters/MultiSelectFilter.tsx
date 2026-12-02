import { ChevronDown, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Single selectable option displayed inside `MultiSelectFilter`.
 */
export interface MultiSelectOption {
  /** Stable entity identifier. */
  id: string;
  /** Human-readable option label. */
  label: string;
  /** Optional colour dot rendered beside the label. */
  color?: string;
  /** Optional secondary caption shown below the label. */
  subtitle?: string;
}

/**
 * Props accepted by `MultiSelectFilter`.
 */
export interface MultiSelectFilterProps {
  /** Accessible filter name (for example, `Developers`). */
  label: string;
  /** Label shown when every option is selected (for example, `All developers`). */
  allLabel: string;
  /** Ordered list of selectable items. */
  options: MultiSelectOption[];
  /** Currently selected option IDs. */
  selectedIds: string[];
  /** Callback receiving the updated ID list (or `null` when all items are selected). */
  onChange: (nextIds: string[] | null) => void;
  /** Optional locked label used on detail pages where this dimension is fixed. */
  lockedLabel?: string;
}

/**
 * Multi-select checkbox popover with a tri-state All toggle and colour swatch indicators.
 *
 * @param props - Filter options, selection state, change handler, and optional locked state.
 * @returns Interactive multi-select filter trigger or locked chip.
 */
export function MultiSelectFilter({
  label,
  allLabel,
  options,
  selectedIds,
  onChange,
  lockedLabel,
}: MultiSelectFilterProps) {
  if (lockedLabel !== undefined) {
    return (
      <div
        aria-label={`${label} locked to ${lockedLabel}`}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#e6e7f2] bg-[#f8f8fd] px-3 text-[13px] font-medium text-[#5e5f6a]"
      >
        <span className="truncate">{lockedLabel}</span>
        <Lock className="h-3.5 w-3.5 shrink-0 text-[#777886]" aria-hidden="true" />
      </div>
    );
  }

  const totalCount = options.length;
  const selectedSet = new Set(selectedIds);
  const selectedCount = options.filter((opt) => selectedSet.has(opt.id)).length;
  const allChecked = totalCount > 0 && selectedCount === totalCount;
  const someChecked = selectedCount > 0 && selectedCount < totalCount;

  let summaryText = allLabel;
  if (totalCount === 0) {
    summaryText = `No ${label.toLowerCase()}`;
  } else if (selectedCount === 0) {
    summaryText = "None selected";
  } else if (selectedCount === 1) {
    summaryText = options.find((opt) => selectedSet.has(opt.id))?.label ?? "1 selected";
  } else if (!allChecked) {
    summaryText = `${selectedCount} of ${totalCount} selected`;
  }

  function handleToggleAll() {
    if (allChecked) {
      onChange([]);
    } else {
      onChange(null);
    }
  }

  function handleToggleOption(id: string) {
    const next = new Set(selectedSet);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    if (next.size === totalCount) {
      onChange(null);
    } else {
      onChange(options.filter((opt) => next.has(opt.id)).map((opt) => opt.id));
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Filter by ${label}`}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#d6d7e4] bg-white px-3 text-[13px] font-medium text-[#191c21] transition-colors hover:border-[#b9b2e6] focus:border-[#4d15c9] focus:ring-2 focus:ring-[#4d15c9]/15 focus:outline-none"
        >
          <span className={cn("truncate", selectedCount === 0 && "text-[#93000a]")}>
            {summaryText}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-[#777886]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] p-2">
        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border-b border-[#eceef7] px-2.5 py-2 text-[13px] font-semibold text-[#191c21] hover:bg-[#f8f8fd]">
          <Checkbox
            checked={allChecked ? true : someChecked ? "indeterminate" : false}
            onCheckedChange={handleToggleAll}
          />
          <span>{allLabel}</span>
        </label>

        <div className="mt-1.5 max-h-[260px] space-y-0.5 overflow-y-auto">
          {options.length === 0 ? (
            <div className="px-2.5 py-3 text-xs text-[#777886]">No active items available.</div>
          ) : (
            options.map((option) => (
              <label
                key={option.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] text-[#191c21] hover:bg-[#f2f3ff]/70"
              >
                <Checkbox
                  checked={selectedSet.has(option.id)}
                  onCheckedChange={() => handleToggleOption(option.id)}
                />
                {option.color && (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: option.color }}
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0 flex-1 truncate">
                  <span className="block truncate font-medium">{option.label}</span>
                  {option.subtitle && (
                    <span className="block truncate text-[11px] text-[#777886]">
                      {option.subtitle}
                    </span>
                  )}
                </span>
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
