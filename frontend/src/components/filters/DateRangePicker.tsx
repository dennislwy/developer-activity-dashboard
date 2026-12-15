import { useMemo, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  buildCalendarGridDays,
  buildDatePresets,
  formatFieldRange,
  formatMonthHeading,
  getTodayIsoDate,
  shiftIsoMonth,
  type DateRange,
} from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const WEEKDAY_HEADERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

/**
 * Props accepted by `DateRangePicker`.
 */
export interface DateRangePickerProps {
  /** Inclusive start date (`YYYY-MM-DD`), or empty/omitted when optional. */
  from?: string;
  /** Inclusive end date (`YYYY-MM-DD`), or empty/omitted when optional. */
  to?: string;
  /** Callback invoked when the user selects a preset or completes a two-click range. */
  onChange: (range: DateRange) => void;
  /** Optional callback enabling a Clear button when a date range is selected. */
  onClear?: () => void;
  /** Placeholder text displayed when `from` or `to` is empty. */
  placeholder?: string;
  /** Accessible label for the trigger button (defaults to `Select date range`). */
  ariaLabel?: string;
}

/**
 * Monday-start calendar range picker with preset shortcuts and `DD-MMM-YYYY – DD-MMM-YYYY` trigger.
 *
 * @param props - Active date range, change callback, and optional clearable/placeholder props.
 * @returns Interactive date range popover trigger and calendar grid.
 */
export function DateRangePicker({
  from,
  to,
  onChange,
  onClear,
  placeholder = "Select date range",
  ariaLabel = "Select date range",
}: DateRangePickerProps) {
  const todayIso = getTodayIsoDate();
  const presets = useMemo(() => buildDatePresets(todayIso), [todayIso]);
  const hasRange = Boolean(from && to);

  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<string>(() =>
    to ? `${to.slice(0, 7)}-01` : `${todayIso.slice(0, 7)}-01`,
  );
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [hoverIso, setHoverIso] = useState<string | null>(null);

  const gridDays = useMemo(() => buildCalendarGridDays(viewMonth), [viewMonth]);
  const viewMonthPrefix = viewMonth.slice(0, 7);

  const activeStart = draftStart ?? (hasRange ? from : null);
  const activeEnd = draftStart ? (hoverIso ?? draftStart) : hasRange ? to : null;
  const rangeMin =
    activeStart && activeEnd ? (activeStart <= activeEnd ? activeStart : activeEnd) : null;
  const rangeMax =
    activeStart && activeEnd ? (activeStart <= activeEnd ? activeEnd : activeStart) : null;

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setViewMonth(to ? `${to.slice(0, 7)}-01` : `${todayIso.slice(0, 7)}-01`);
      setDraftStart(null);
      setHoverIso(null);
    }
  }

  function handleDayClick(iso: string) {
    if (!draftStart) {
      setDraftStart(iso);
      setHoverIso(iso);
      return;
    }
    const ordered: DateRange =
      draftStart <= iso ? { from: draftStart, to: iso } : { from: iso, to: draftStart };
    onChange(ordered);
    setDraftStart(null);
    setHoverIso(null);
    setOpen(false);
  }

  function handlePresetClick(presetRange: DateRange) {
    onChange(presetRange);
    setViewMonth(`${presetRange.to.slice(0, 7)}-01`);
    setDraftStart(null);
    setHoverIso(null);
    setOpen(false);
  }

  function handleJumpToday() {
    setViewMonth(`${todayIso.slice(0, 7)}-01`);
  }

  function handleClear() {
    onClear?.();
    setDraftStart(null);
    setHoverIso(null);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#d6d7e4] bg-white px-3 text-[13px] font-medium text-[#191c21] transition-colors hover:border-[#b9b2e6] focus:border-[#4d15c9] focus:ring-2 focus:ring-[#4d15c9]/15 focus:outline-none"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-[#4d15c9]" aria-hidden="true" />
            {hasRange && from && to ? (
              <span className="truncate tabular-nums">{formatFieldRange(from, to)}</span>
            ) : (
              <span className="truncate font-normal text-[#777886]">{placeholder}</span>
            )}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-[#777886]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <div className="flex flex-col sm:flex-row">
          <div className="flex flex-row flex-wrap gap-1 border-b border-[#eceef7] bg-[#f8f8fd] p-2.5 sm:w-[144px] sm:flex-col sm:border-r sm:border-b-0">
            {presets.map((preset) => {
              const isSelected =
                !draftStart && hasRange && preset.from === from && preset.to === to;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick({ from: preset.from, to: preset.to })}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
                    isSelected
                      ? "bg-[#dfe0ff] font-semibold text-[#4d15c9]"
                      : "text-[#5e5f6a] hover:bg-white hover:text-[#191c21]",
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="w-[292px] p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setViewMonth((prev) => shiftIsoMonth(prev, -1))}
                aria-label="Previous month"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e6e7f2] text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-[13px] font-semibold text-[#191c21]">
                {formatMonthHeading(viewMonth)}
              </span>
              <button
                type="button"
                onClick={() => setViewMonth((prev) => shiftIsoMonth(prev, 1))}
                aria-label="Next month"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e6e7f2] text-[#5e5f6a] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center">
              {WEEKDAY_HEADERS.map((label) => (
                <span
                  key={label}
                  className="py-1 text-[11px] font-semibold text-[#777886] uppercase"
                >
                  {label}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-0.5">
              {gridDays.map((iso) => {
                const inMonth = iso.startsWith(viewMonthPrefix);
                const isToday = iso === todayIso;
                const isStart = rangeMin !== null && iso === rangeMin;
                const isEnd = rangeMax !== null && iso === rangeMax;
                const inRange =
                  rangeMin !== null && rangeMax !== null && iso > rangeMin && iso < rangeMax;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => handleDayClick(iso)}
                    onMouseEnter={() => {
                      if (draftStart) {
                        setHoverIso(iso);
                      }
                    }}
                    aria-label={iso}
                    className={cn(
                      "relative flex h-8 w-full items-center justify-center text-xs transition-colors tabular-nums",
                      !inMonth && "text-[#a5a7b6]",
                      inMonth && !isStart && !isEnd && "text-[#191c21] hover:bg-[#f2f3ff]",
                      inRange && "bg-[#f2f3ff] font-medium text-[#4d15c9]",
                      (isStart || isEnd) && "rounded-lg bg-[#4d15c9] font-semibold text-white",
                      isToday && !isStart && !isEnd && "font-bold text-[#4d15c9] underline",
                    )}
                  >
                    {Number(iso.slice(8, 10))}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-[#eceef7] pt-2.5 text-[11px] text-[#777886]">
              <span>{draftStart ? "Select end date" : "Click a start date"}</span>
              <div className="flex items-center gap-3">
                {onClear && hasRange && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="font-semibold text-[#5e5f6a] hover:text-[#93000a] hover:underline"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="font-semibold text-[#4d15c9] hover:underline"
                >
                  Today
                </button>
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
