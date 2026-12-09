import { useMemo, useState } from "react";
import { ChevronDown, Folder, Lock, Search, X } from "lucide-react";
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
  /** Optional group key used to cluster related options with a group-level toggle. */
  groupKey?: string;
  /** Optional group display label shown in the group header. */
  groupLabel?: string;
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
 * Multi-select checkbox popover with a tri-state All toggle, optional group headers with
 * group-level tri-state checkboxes, quick search for large lists, and colour swatch indicators.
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
  const [search, setSearch] = useState("");

  const hasGroups = useMemo(() => {
    const keys = new Set(options.map((o) => o.groupKey).filter(Boolean));
    return keys.size > 1;
  }, [options]);

  const showSearch = options.length > 8 || hasGroups;

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return options;
    }
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle?.toLowerCase().includes(q) ?? false) ||
        (opt.groupLabel?.toLowerCase().includes(q) ?? false) ||
        (opt.groupKey?.toLowerCase().includes(q) ?? false),
    );
  }, [options, search]);

  const groupedOptions = useMemo(() => {
    if (!hasGroups) {
      return null;
    }
    const map = new Map<string, { key: string; label: string; items: MultiSelectOption[] }>();
    for (const opt of filteredOptions) {
      const key = opt.groupKey ?? "other";
      const groupLabel = opt.groupLabel ?? "Other";
      const existing = map.get(key);
      if (existing) {
        existing.items.push(opt);
      } else {
        map.set(key, { key, label: groupLabel, items: [opt] });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [hasGroups, filteredOptions]);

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

  function commitSelection(next: Set<string>) {
    if (next.size === totalCount) {
      onChange(null);
    } else {
      onChange(options.filter((opt) => next.has(opt.id)).map((opt) => opt.id));
    }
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
    commitSelection(next);
  }

  function handleToggleGroup(groupItems: MultiSelectOption[]) {
    const next = new Set(selectedSet);
    const groupAllSelected = groupItems.every((item) => next.has(item.id));
    if (groupAllSelected) {
      for (const item of groupItems) {
        next.delete(item.id);
      }
    } else {
      for (const item of groupItems) {
        next.add(item.id);
      }
    }
    commitSelection(next);
  }

  function renderOptionRow(option: MultiSelectOption, indented = false) {
    return (
      <label
        key={option.id}
        className={cn(
          "flex cursor-pointer items-center gap-2.5 rounded-lg py-1.5 pr-2.5 text-[13px] text-[#191c21] hover:bg-[#f2f3ff]/70",
          indented ? "pl-6" : "pl-2.5",
        )}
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
            <span className="block truncate text-[11px] text-[#777886]">{option.subtitle}</span>
          )}
        </span>
      </label>
    );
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
      <PopoverContent align="start" className={cn("p-2", hasGroups ? "w-[320px]" : "w-[260px]")}>
        {showSearch && (
          <div className="relative mb-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#777886]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${label.toLowerCase()}…`}
              aria-label={`Search ${label.toLowerCase()}`}
              className="h-8 w-full rounded-lg border border-[#e2e3ef] bg-[#f8f8fd] pr-7 pl-8 text-xs text-[#191c21] placeholder:text-[#777886] focus:border-[#4d15c9] focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label={`Clear ${label.toLowerCase()} search`}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:text-[#4d15c9]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border-b border-[#eceef7] px-2.5 py-2 text-[13px] font-semibold text-[#191c21] hover:bg-[#f8f8fd]">
          <Checkbox
            checked={allChecked ? true : someChecked ? "indeterminate" : false}
            onCheckedChange={handleToggleAll}
          />
          <span>{allLabel}</span>
        </label>

        <div className="mt-1.5 max-h-[300px] space-y-0.5 overflow-y-auto">
          {filteredOptions.length === 0 ? (
            <div className="px-2.5 py-3 text-xs text-[#777886]">
              {options.length === 0 ? "No active items available." : "No matching items."}
            </div>
          ) : groupedOptions ? (
            groupedOptions.map((group) => {
              const groupSelectedCount = group.items.filter((i) => selectedSet.has(i.id)).length;
              const groupAll = groupSelectedCount === group.items.length;
              const groupSome = groupSelectedCount > 0 && !groupAll;
              return (
                <div key={group.key} className="pb-1.5">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[#f8f8fd] px-2.5 py-1.5 text-xs font-semibold text-[#191c21] hover:bg-[#f2f3ff]">
                    <Checkbox
                      checked={groupAll ? true : groupSome ? "indeterminate" : false}
                      onCheckedChange={() => handleToggleGroup(group.items)}
                    />
                    <Folder className="h-3.5 w-3.5 shrink-0 text-[#4d15c9]" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{group.label}</span>
                    <span className="shrink-0 text-[10px] font-medium text-[#777886] tabular-nums">
                      {groupSelectedCount}/{group.items.length}
                    </span>
                  </label>
                  <div className="mt-0.5 space-y-0.5">
                    {group.items.map((option) => renderOptionRow(option, true))}
                  </div>
                </div>
              );
            })
          ) : (
            filteredOptions.map((option) => renderOptionRow(option))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
