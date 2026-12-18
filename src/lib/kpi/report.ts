import "server-only";
import { achievement, computeKpis, growth, type Kpis, type Totals, EMPTY_TOTALS, addTotals } from "./formulas";
import { salesSeries, salesTargets, totalsByStore } from "./engine";
import { lflEligibility, type LflReason } from "./lfl";
import { addDays, daysBetween, shiftYears, type Range } from "./periods";
import type { AnalyticsFilter } from "./filter";
import type { Locale } from "@/lib/i18n";

const sum = (m: Map<string, Totals>, ids?: string[]) => {
  let t = { ...EMPTY_TOTALS };
  for (const [k, v] of m) if (!ids || ids.includes(k)) t = addTotals(t, v);
  return t;
};

export type Snapshot = {
  cur: Kpis;
  prev: Kpis;
  ly: Kpis;
  target: number | null;
  achievement: number | null;
  /** % change vs previous period and vs same dates last year, per KPI */
  vsPrev: Record<keyof Kpis, number | null>;
  vsLy: Record<keyof Kpis, number | null>;
  byStore: Map<string, Totals>;
  lfl: LflSummary;
};

function deltas(a: Kpis, b: Kpis) {
  const o = {} as Record<keyof Kpis, number | null>;
  for (const k of Object.keys(a) as (keyof Kpis)[]) o[k] = growth(a[k], b[k]);
  return o;
}

export async function snapshot(f: AnalyticsFilter): Promise<Snapshot> {
  const p = f.period;
  const [curS, prevS, lyS, tg] = await Promise.all([
    totalsByStore(f.storeIds, p.current),
    totalsByStore(f.storeIds, p.previous),
    totalsByStore(f.storeIds, p.lastYear),
    salesTargets(f.storeIds, p.current, f.proration),
  ]);
  const cur = computeKpis(sum(curS), f.conventions);
  const prev = computeKpis(sum(prevS), f.conventions);
  const ly = computeKpis(sum(lyS), f.conventions);
  return {
    cur,
    prev,
    ly,
    target: tg.total,
    achievement: achievement(cur.net, tg.total),
    vsPrev: deltas(cur, prev),
    vsLy: deltas(cur, ly),
    byStore: curS,
    lfl: lflFrom(f, p.current, p.lastYear, curS, lyS),
  };
}

export type LflStore = { storeId: string; name: string; eligible: boolean; reason: LflReason | null; cur: number; ly: number; growth: number | null };
export type LflSummary = { growth: number | null; cur: number; ly: number; stores: LflStore[]; comparable: number };

/** LFL from already-loaded per-store totals for the current and last-year ranges. */
export function lflFrom(f: AnalyticsFilter, current: Range, lastYear: Range, curS: Map<string, Totals>, lyS: Map<string, Totals>): LflSummary {
  const min = Number(f.settings["lfl.minMonthsOpen"]);
  const stores: LflStore[] = f.stores
    .filter((s) => f.storeIds.includes(s.id))
    .map((s) => {
      const cur = curS.get(s.id)?.net ?? 0;
      const ly = lyS.get(s.id)?.net ?? 0;
      const e = lflEligibility(s, current, lastYear, min);
      const reason: LflReason | null = !e.ok ? e.reason : ly <= 0 ? "noHistory" : null;
      return { storeId: s.id, name: s.name, eligible: reason === null, reason, cur, ly, growth: reason === null ? growth(cur, ly) : null };
    });
  const comp = stores.filter((s) => s.eligible);
  const cur = comp.reduce((a, s) => a + s.cur, 0);
  const ly = comp.reduce((a, s) => a + s.ly, 0);
  return { growth: comp.length ? growth(cur, ly) : null, cur, ly, stores, comparable: comp.length };
}

export async function lflForRange(f: AnalyticsFilter, current: Range) {
  const lastYear = { from: shiftYears(current.from, -1), to: shiftYears(current.to, -1) };
  const [curS, lyS] = await Promise.all([totalsByStore(f.storeIds, current), totalsByStore(f.storeIds, lastYear)]);
  return lflFrom(f, current, lastYear, curS, lyS);
}

/** Grain that keeps a chart readable: days up to ~2 months, weeks up to ~7 months, then months. */
export const grainFor = (r: Range) => (daysBetween(r) <= 62 ? "day" : daysBetween(r) <= 210 ? "week" : "month");

/** Current-period series aligned position-by-position with the same dates last year. */
export async function trend(f: AnalyticsFilter, locale: Locale) {
  const p = f.period;
  const grain = grainFor(p.current);
  const ws = f.settings["business.weekStart"];
  const [cur, ly] = await Promise.all([salesSeries(f.storeIds, p.current, grain, ws), salesSeries(f.storeIds, p.lastYear, grain, ws)]);
  const curMap = new Map(cur.map((x) => [x.bucket, x.net]));
  const lyMap = new Map(ly.map((x) => [x.bucket, x.net]));
  // Enumerate buckets of the current range so empty days show as 0 sales (sales are recorded, so absence = none).
  const buckets: string[] = [];
  if (grain === "day") for (let d = p.current.from; d <= p.current.to; d = addDays(d, 1)) buckets.push(d);
  else for (const x of cur) buckets.push(x.bucket);
  const fmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", grain === "month" ? { month: "short", year: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
  const lyBuckets = grain === "day" ? buckets.map((b) => shiftYears(b, -1)) : ly.map((x) => x.bucket);
  return buckets.map((b, i) => ({
    label: fmt.format(new Date(`${b}T00:00:00Z`)),
    currentDate: b,
    current: curMap.get(b) ?? 0,
    lastYearDate: lyBuckets[i] ?? "",
    lastYear: lyBuckets[i] ? (lyMap.get(lyBuckets[i]) ?? 0) : null,
  }));
}
