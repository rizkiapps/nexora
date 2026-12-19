/**
 * Manual sales history (sales_history): monthly figures per store x category for
 * months before NEXORA held transactions. Pure helpers, used by the engine.
 *
 * Rules
 *  - A store-month with any history rows uses those rows INSTEAD of its transactions
 *    (the engine excludes that store-month's transactions), so nothing is counted twice.
 *  - A range that covers part of a month gets the month's figures prorated by calendar
 *    days (e.g. 1–18 Dec takes 18/31 of December).
 *  - Daily / weekly charts spread a month evenly over its days.
 */
import { addDays, daysBetween, type Range } from "./periods";

export type HistoryRow = { storeId: string; categoryId: string; month: string; net: number; invoices: number | null; units: number | null };

const lastDay = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Share of a month (YYYY-MM-01) that falls inside the range, 0..1. */
export function monthFactor(month: string, r: Range): number {
  const end = lastDay(month);
  const from = month > r.from ? month : r.from;
  const to = end < r.to ? end : r.to;
  if (from > to) return 0;
  return daysBetween({ from, to }) / daysBetween({ from: month, to: end });
}

export type HistoryAgg = { net: number; invoices: number; units: number; netWithoutInvoices: number; netWithoutUnits: number };
const empty = (): HistoryAgg => ({ net: 0, invoices: 0, units: 0, netWithoutInvoices: 0, netWithoutUnits: 0 });

/** Prorated totals grouped by a key (store id, category id, ...). */
export function aggregateHistory(rows: HistoryRow[], r: Range, key: (x: HistoryRow) => string): Map<string, HistoryAgg> {
  const out = new Map<string, HistoryAgg>();
  for (const x of rows) {
    const f = monthFactor(x.month, r);
    if (f <= 0) continue;
    const a = out.get(key(x)) ?? empty();
    a.net += x.net * f;
    if (x.invoices === null) a.netWithoutInvoices += x.net * f;
    else a.invoices += x.invoices * f;
    if (x.units === null) a.netWithoutUnits += x.net * f;
    else a.units += x.units * f;
    out.set(key(x), a);
  }
  return out;
}

/** Daily values (net, invoices, units) of the history inside the range, spread evenly over each month. */
export function dailyHistory(rows: HistoryRow[], r: Range): Map<string, { net: number; invoices: number; units: number }> {
  const out = new Map<string, { net: number; invoices: number; units: number }>();
  for (const x of rows) {
    const end = lastDay(x.month);
    const dim = daysBetween({ from: x.month, to: end });
    const from = x.month > r.from ? x.month : r.from;
    const to = end < r.to ? end : r.to;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const v = out.get(d) ?? { net: 0, invoices: 0, units: 0 };
      v.net += x.net / dim;
      v.invoices += (x.invoices ?? 0) / dim;
      v.units += (x.units ?? 0) / dim;
      out.set(d, v);
    }
  }
  return out;
}
