/**
 * Identifier for one of the Monday-based date range presets.
 */
export type DatePresetId =
  | "today"
  | "yesterday"
  | "last7"
  | "last14"
  | "last30"
  | "this-week"
  | "this-month"
  | "this-year"
  | "last-week"
  | "last-month"
  | "last-year";

/**
 * Inclusive calendar date range represented as ISO `YYYY-MM-DD` strings.
 */
export interface DateRange {
  /** Inclusive start date (`YYYY-MM-DD`). */
  from: string;
  /** Inclusive end date (`YYYY-MM-DD`). */
  to: string;
}

/**
 * Named date preset displayed in the calendar range picker sidebar.
 */
export interface DatePreset extends DateRange {
  /** Stable preset identifier. */
  id: DatePresetId;
  /** Human-readable preset label. */
  label: string;
}

/**
 * Formats a `Date` instance using its local year, month, and day into `YYYY-MM-DD`.
 *
 * @param date - Local `Date` object.
 * @returns ISO calendar date string (`YYYY-MM-DD`).
 */
export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns today's local calendar date as `YYYY-MM-DD`.
 *
 * @returns Current local ISO date string.
 */
export function getTodayIsoDate(): string {
  return toLocalIsoDate(new Date());
}

/**
 * Parses an ISO calendar date (`YYYY-MM-DD`) into a UTC midnight `Date` to avoid DST shifts.
 *
 * @param iso - Calendar date string (`YYYY-MM-DD`).
 * @returns UTC midnight `Date` instance.
 */
export function parseIsoDateUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/**
 * Shifts an ISO calendar date by a signed number of days.
 *
 * @param iso - Starting calendar date (`YYYY-MM-DD`).
 * @param days - Signed offset in days.
 * @returns Shifted calendar date (`YYYY-MM-DD`).
 */
export function shiftIsoDate(iso: string, days: number): string {
  const d = parseIsoDateUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Shifts the first day of a calendar month (`YYYY-MM-01`) by a signed number of months.
 *
 * @param monthStartIso - First day of a month (`YYYY-MM-01`).
 * @param months - Signed offset in months.
 * @returns First day of the resulting month (`YYYY-MM-01`).
 */
export function shiftIsoMonth(monthStartIso: string, months: number): string {
  const d = parseIsoDateUtc(monthStartIso);
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  return d.toISOString().slice(0, 10);
}

const MS_PER_DAY = 86_400_000;

/**
 * Returns `true` when the inclusive calendar date range (`from`..`to`) spans at least `minDays` days.
 *
 * @param from - Inclusive start date (`YYYY-MM-DD`).
 * @param to - Inclusive end date (`YYYY-MM-DD`).
 * @param minDays - Minimum inclusive number of calendar days required.
 * @returns `true` if `from` and `to` are valid and `(to - from) + 1 >= minDays`.
 */
export function isDateRangeAtLeastDays(from: string, to: string, minDays: number): boolean {
  if (!from || !to || to < from) {
    return false;
  }
  const startMs = parseIsoDateUtc(from).getTime();
  const endMs = parseIsoDateUtc(to).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return false;
  }
  const inclusiveDays = Math.floor((endMs - startMs) / MS_PER_DAY) + 1;
  return inclusiveDays >= minDays;
}

/**
 * Returns `true` when the inclusive calendar date range (`from`..`to`) spans more than 2 calendar months.
 *
 * @param from - Inclusive start date (`YYYY-MM-DD`).
 * @param to - Inclusive end date (`YYYY-MM-DD`).
 * @returns `true` if `to` reaches or passes the same day 2 calendar months after `from`.
 */
export function isDateRangeMoreThanTwoMonths(from: string, to: string): boolean {
  if (!from || !to || to <= from) {
    return false;
  }
  const start = parseIsoDateUtc(from);
  const targetYear = start.getUTCFullYear();
  const targetMonth = start.getUTCMonth() + 2;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(start.getUTCDate(), lastDayOfTargetMonth);
  const threshold = new Date(Date.UTC(targetYear, targetMonth, clampedDay))
    .toISOString()
    .slice(0, 10);
  return to >= threshold;
}

/**
 * Computes the Monday start date of the week containing `iso`.
 *
 * @param iso - Reference calendar date (`YYYY-MM-DD`).
 * @returns ISO date of the Monday starting that week.
 */
export function getMondayOfWeek(iso: string): string {
  const d = parseIsoDateUtc(iso);
  // Map Sunday (0) to 6 and Monday (1) to 0 so weeks always begin on Monday.
  const offsetFromMonday = (d.getUTCDay() + 6) % 7;
  return shiftIsoDate(iso, -offsetFromMonday);
}

/**
 * Builds the ordered Monday-based date presets relative to `todayIso`.
 *
 * @param todayIso - Reference "today" calendar date (`YYYY-MM-DD`).
 * @returns Ordered list of date presets matching the calendar UI.
 */
export function buildDatePresets(todayIso: string): DatePreset[] {
  const yesterdayIso = shiftIsoDate(todayIso, -1);
  const thisWeekStart = getMondayOfWeek(todayIso);
  const thisMonthStart = `${todayIso.slice(0, 7)}-01`;
  const thisYearStart = `${todayIso.slice(0, 4)}-01-01`;
  const todayUtc = parseIsoDateUtc(todayIso);
  const prevYear = todayUtc.getUTCFullYear() - 1;
  const lastMonthStart = new Date(
    Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() - 1, 1),
  )
    .toISOString()
    .slice(0, 10);
  const lastMonthEnd = shiftIsoDate(thisMonthStart, -1);

  return [
    { id: "today", label: "Today", from: todayIso, to: todayIso },
    { id: "yesterday", label: "Yesterday", from: yesterdayIso, to: yesterdayIso },
    { id: "last7", label: "Last 7 days", from: shiftIsoDate(todayIso, -6), to: todayIso },
    { id: "last14", label: "Last 14 days", from: shiftIsoDate(todayIso, -13), to: todayIso },
    { id: "last30", label: "Last 30 days", from: shiftIsoDate(todayIso, -29), to: todayIso },
    { id: "this-week", label: "This week", from: thisWeekStart, to: todayIso },
    { id: "this-month", label: "This month", from: thisMonthStart, to: todayIso },
    { id: "this-year", label: "This year", from: thisYearStart, to: todayIso },
    {
      id: "last-week",
      label: "Last week",
      from: shiftIsoDate(thisWeekStart, -7),
      to: shiftIsoDate(thisWeekStart, -1),
    },
    { id: "last-month", label: "Last month", from: lastMonthStart, to: lastMonthEnd },
    { id: "last-year", label: "Last year", from: `${prevYear}-01-01`, to: `${prevYear}-12-31` },
  ];
}

const fieldDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const summaryDateFormatter = new Intl.DateTimeFormat("en-MY", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const shortDayFormatter = new Intl.DateTimeFormat("en-MY", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const monthHeadingFormatter = new Intl.DateTimeFormat("en-MY", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Formats an ISO date for the date range picker trigger (`26-Nov-2026`).
 *
 * @param iso - Calendar date (`YYYY-MM-DD`).
 * @returns Hyphenated `DD-MMM-YYYY` display string.
 */
export function formatFieldDate(iso: string): string {
  return fieldDateFormatter.format(parseIsoDateUtc(iso)).replaceAll(" ", "-");
}

/**
 * Formats an inclusive date range for the picker input (`26-Nov-2026 – 02-Dec-2026`).
 *
 * @param from - Start date (`YYYY-MM-DD`).
 * @param to - End date (`YYYY-MM-DD`).
 * @returns Formatted range string separated by an en-dash.
 */
export function formatFieldRange(from: string, to: string): string {
  return `${formatFieldDate(from)} – ${formatFieldDate(to)}`;
}

/**
 * Formats an ISO date for summary and table captions (`26 Nov 2026`).
 *
 * @param iso - Calendar date (`YYYY-MM-DD`).
 * @returns Readable date string.
 */
export function formatSummaryDate(iso: string): string {
  return summaryDateFormatter.format(parseIsoDateUtc(iso));
}

/**
 * Formats an ISO date for daily chart axis ticks (`26 Nov`).
 *
 * @param iso - Calendar date (`YYYY-MM-DD`).
 * @returns Day and abbreviated month string.
 */
export function formatShortDay(iso: string): string {
  return shortDayFormatter.format(parseIsoDateUtc(iso));
}

/**
 * Formats a month start ISO date (`YYYY-MM-01`) as a calendar header (`December 2026`).
 *
 * @param monthStartIso - First day of the month (`YYYY-MM-01`).
 * @returns Long month name and year.
 */
export function formatMonthHeading(monthStartIso: string): string {
  return monthHeadingFormatter.format(parseIsoDateUtc(monthStartIso));
}

/**
 * Generates the 42 calendar cells (6 Monday-start weeks) displayed for a given month.
 *
 * @param monthStartIso - First day of the month (`YYYY-MM-01`).
 * @returns Ordered array of 42 ISO dates.
 */
export function buildCalendarGridDays(monthStartIso: string): string[] {
  const firstOfMonth = parseIsoDateUtc(monthStartIso);
  const offsetFromMonday = (firstOfMonth.getUTCDay() + 6) % 7;
  const gridStart = shiftIsoDate(monthStartIso, -offsetFromMonday);
  return Array.from({ length: 42 }, (_, idx) => shiftIsoDate(gridStart, idx));
}
