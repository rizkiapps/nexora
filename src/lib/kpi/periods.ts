/**
 * Reporting periods. Pure functions over ISO dates (YYYY-MM-DD, business dates).
 *
 * Rules (documented in the README and shown in the UI):
 * - Week starts on the configured day (default Monday).
 * - Quarter, semester and year follow the configured fiscal-year start month.
 * - A period that hasn't ended yet is cut at "today" (period-to-date). Its
 *   comparisons use the same number of elapsed days, so a half month is never
 *   compared with a full month.
 * - "Previous" = the immediately preceding period of the same type.
 *   "Last year" = the same dates one year earlier (29 Feb → 28 Feb).
 */

export const PERIOD_TYPES = ["day", "week", "month", "quarter", "semester", "year", "custom"] as const;
export type PeriodType = (typeof PERIOD_TYPES)[number];

export type Range = { from: string; to: string };
export type Period = {
  type: PeriodType;
  /** Full nominal period, e.g. the whole month. */
  full: Range;
  /** What is actually measured: full period cut at today. */
  current: Range;
  previous: Range;
  lastYear: Range;
  /** True when the period is still running (cut at today). */
  toDate: boolean;
  days: number;
};

export type PeriodSettings = { weekStart: number; fiscalYearStartMonth: number };

const DAY = 864e5;
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => iso(t(d) + n * DAY);
export const daysBetween = (r: Range) => Math.round((t(r.to) - t(r.from)) / DAY) + 1;
const ymd = (d: string) => d.split("-").map(Number) as [number, number, number];
const make = (y: number, m: number, day: number) => iso(Date.UTC(y, m - 1, day)); // month may overflow, Date.UTC normalises
const lastDayOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Same calendar date one year earlier (or later); 29 Feb maps to 28 Feb. */
export function shiftYears(d: string, years: number) {
  const [y, m, day] = ymd(d);
  return make(y + years, m, Math.min(day, lastDayOfMonth(y + years, m)));
}

export type Grain = "day" | "week" | "month";

/**
 * Every bucket key a range covers: each day, each week start (per the week-start
 * setting, 0 = Sunday), or each first-of-month. Keys match engine.salesSeries, so
 * a bucket with no sales is still listed (as zero) instead of being skipped.
 */
export function bucketsFor(r: Range, grain: Grain, weekStart: number): string[] {
  const out: string[] = [];
  if (grain === "day") for (let d = r.from; d <= r.to; d = addDays(d, 1)) out.push(d);
  else if (grain === "week") {
    const dow = new Date(t(r.from)).getUTCDay();
    for (let d = addDays(r.from, -((dow - weekStart + 7) % 7)); d <= r.to; d = addDays(d, 7)) out.push(d);
  } else for (let d = `${r.from.slice(0, 7)}-01`; d <= r.to; d = shiftMonths(d, 1)) out.push(d);
  return out;
}

/** The bucket to compare with last year: same date (day, month) or the same weekday 52 weeks earlier (week). */
export const lastYearBucket = (b: string, grain: Grain) => (grain === "week" ? addDays(b, -364) : shiftYears(b, -1));

/** Add whole months, clamping the day to the target month's length. */
export function shiftMonths(d: string, months: number) {
  const [y, m, day] = ymd(d);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return make(ny, nm, Math.min(day, lastDayOfMonth(ny, nm)));
}

/** First day of the fiscal block (quarter=3, semester=6, year=12 months) containing `d`. */
function fiscalBlockStart(d: string, months: number, fyStart: number) {
  const [y, m] = ymd(d);
  const offset = (m - fyStart + 12) % 12; // months since fiscal-year start
  const blockOffset = Math.floor(offset / months) * months;
  return shiftMonths(make(y, m, 1), blockOffset - offset);
}

function fullRange(type: Exclude<PeriodType, "custom">, anchor: string, s: PeriodSettings): Range {
  switch (type) {
    case "day":
      return { from: anchor, to: anchor };
    case "week": {
      const dow = new Date(t(anchor)).getUTCDay();
      const from = addDays(anchor, -((dow - s.weekStart + 7) % 7));
      return { from, to: addDays(from, 6) };
    }
    case "month": {
      const [y, m] = ymd(anchor);
      return { from: make(y, m, 1), to: make(y, m, lastDayOfMonth(y, m)) };
    }
    case "quarter":
    case "semester":
    case "year": {
      const months = type === "quarter" ? 3 : type === "semester" ? 6 : 12;
      const from = fiscalBlockStart(anchor, months, s.fiscalYearStartMonth);
      return { from, to: addDays(shiftMonths(from, months), -1) };
    }
  }
}

/**
 * Build a period. `anchor` is any date inside the wanted period; `custom` is
 * used when type = "custom". `today` caps running periods.
 */
export function resolvePeriod(type: PeriodType, anchor: string, today: string, s: PeriodSettings, custom?: Range): Period {
  let full: Range;
  let previousFull: Range;
  if (type === "custom") {
    const c = custom ?? { from: anchor, to: anchor };
    full = c.from <= c.to ? c : { from: c.to, to: c.from };
    const n = daysBetween(full);
    previousFull = { from: addDays(full.from, -n), to: addDays(full.from, -1) };
  } else {
    full = fullRange(type, anchor, s);
    previousFull = fullRange(type, addDays(full.from, -1), s);
  }
  const toDate = full.to > today && full.from <= today;
  const current: Range = { from: full.from, to: toDate ? today : full.to };
  const elapsed = daysBetween(current);
  // Previous period: same elapsed length from its start, never beyond its own end.
  const previous: Range = { from: previousFull.from, to: minIso(addDays(previousFull.from, elapsed - 1), previousFull.to) };
  const lastYear: Range = { from: shiftYears(current.from, -1), to: shiftYears(current.to, -1) };
  return { type, full, current, previous, lastYear, toDate, days: elapsed };
}

const minIso = (a: string, b: string) => (a < b ? a : b);

/** Months (YYYY-MM-01) overlapping a range, with how many of their days fall inside it. */
export function monthsInRange(r: Range): { month: string; daysIn: number; daysInMonth: number }[] {
  const out = [];
  let cur = r.from.slice(0, 8) + "01";
  while (cur <= r.to) {
    const [y, m] = ymd(cur);
    const end = make(y, m, lastDayOfMonth(y, m));
    const a = cur < r.from ? r.from : cur;
    const b = end > r.to ? r.to : end;
    out.push({ month: cur, daysIn: daysBetween({ from: a, to: b }), daysInMonth: lastDayOfMonth(y, m) });
    cur = shiftMonths(cur, 1);
  }
  return out;
}
