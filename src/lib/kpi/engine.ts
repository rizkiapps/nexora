import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { EMPTY_TOTALS, addTotals, type Totals } from "./formulas";
import { daysBetween, monthsInRange, type Range } from "./periods";
import { aggregateHistory, dailyHistory, type HistoryRow } from "./history";

/**
 * Aggregation engine. Everything is computed in PostgreSQL from saved records:
 *   - transactions with status COMPLETED only (voided invoices never count),
 *   - transaction_items (category/product snapshots taken at sale time),
 *   - daily_traffic (missing day ≠ zero),
 *   - sales_targets.
 * Callers pass the already-authorised list of store ids.
 */

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Excludes transactions of store-months that have manual sales history (those
 * months are represented by the history rows instead). `alias` is the transactions
 * table alias including the dot, e.g. "t.".
 */
const noHistory = (alias: string) =>
  Prisma.sql`AND NOT EXISTS (SELECT 1 FROM sales_history h WHERE h.store_id = ${Prisma.raw(alias)}store_id AND h.month = date_trunc('month', ${Prisma.raw(alias)}date)::date)`;

/** Manual history rows touching the range for the stores (see history.ts). */
export async function historyRows(storeIds: string[], r: Range): Promise<HistoryRow[]> {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ store_id: string; category_id: string; month: Date; net: unknown; invoices: number | null; units: number | null }[]>(Prisma.sql`
    SELECT store_id, category_id, month, net_sales AS net, invoices, units
    FROM sales_history
    WHERE store_id IN (${Prisma.join(storeIds)}) AND month <= ${d(r.to)} AND month >= date_trunc('month', ${d(r.from)}::date)::date`);
  return rows.map((x) => ({ storeId: x.store_id, categoryId: x.category_id, month: x.month.toISOString().slice(0, 10), net: n(x.net), invoices: x.invoices, units: x.units }));
}

/** Optional "AND salesperson_id = …" fragment. */
const sp = (id?: string, alias = "") => (id ? Prisma.sql`AND ${Prisma.raw(alias)}salesperson_id = ${id}` : Prisma.empty);

/** Totals per store for a range (sales joined with traffic per store-day). */
export async function totalsByStore(storeIds: string[], r: Range): Promise<Map<string, Totals>> {
  const out = new Map<string, Totals>();
  if (storeIds.length === 0) return out;
  const rows = await db.$queryRaw<
    { store_id: string; net: unknown; gross: unknown; discount: unknown; invoices: unknown; units: unknown; traffic: unknown; inv_t: unknown; net_t: unknown; gross_t: unknown; traffic_days: unknown }[]
  >(Prisma.sql`
    WITH s AS (
      SELECT store_id, date, count(*) AS inv, sum(units) AS units, sum(net_total) AS net,
             sum(gross_total) AS gross, sum(discount_total) AS disc
      FROM transactions
      WHERE status = 'COMPLETED' AND store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)} ${noHistory("transactions.")}
      GROUP BY store_id, date
    ), tr AS (
      SELECT store_id, date, count FROM daily_traffic
      WHERE store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)}
    )
    SELECT COALESCE(s.store_id, tr.store_id) AS store_id,
           sum(s.net) AS net, sum(s.gross) AS gross, sum(s.disc) AS discount,
           sum(s.inv) AS invoices, sum(s.units) AS units,
           sum(tr.count) AS traffic,
           sum(CASE WHEN tr.count IS NOT NULL THEN s.inv END) AS inv_t,
           sum(CASE WHEN tr.count IS NOT NULL THEN s.net END) AS net_t,
           sum(CASE WHEN tr.count IS NOT NULL THEN s.gross END) AS gross_t,
           count(tr.count) AS traffic_days
    FROM s FULL OUTER JOIN tr ON s.store_id = tr.store_id AND s.date = tr.date
    GROUP BY 1`);

  const stores = await db.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, openingDate: true, closingDate: true } });
  for (const st of stores) {
    out.set(st.id, { ...EMPTY_TOTALS, storeDays: openDays(st, r) });
  }
  for (const x of rows) {
    const cur = out.get(x.store_id) ?? { ...EMPTY_TOTALS };
    out.set(x.store_id, {
      ...cur,
      net: n(x.net),
      gross: n(x.gross),
      discount: n(x.discount),
      invoices: n(x.invoices),
      units: n(x.units),
      traffic: n(x.traffic),
      invoicesOnTrafficDays: n(x.inv_t),
      netOnTrafficDays: n(x.net_t),
      grossOnTrafficDays: n(x.gross_t),
      trafficDays: n(x.traffic_days),
    });
  }
  // Manual history for store-months without NEXORA transactions (prorated to the range).
  for (const [storeId, h] of aggregateHistory(await historyRows(storeIds, r), r, (x) => x.storeId)) {
    const cur = out.get(storeId) ?? { ...EMPTY_TOTALS };
    out.set(storeId, {
      ...cur,
      net: cur.net + h.net,
      gross: cur.gross + h.net,
      invoices: cur.invoices + Math.round(h.invoices),
      units: cur.units + Math.round(h.units),
      netWithoutInvoices: cur.netWithoutInvoices + h.netWithoutInvoices,
      netWithoutUnits: cur.netWithoutUnits + h.netWithoutUnits,
    });
  }
  return out;
}

/** Days in the range when the store was open (unknown opening date = whole range). */
function openDays(st: { openingDate: Date | null; closingDate: Date | null }, r: Range) {
  const o = st.openingDate?.toISOString().slice(0, 10);
  const c = st.closingDate?.toISOString().slice(0, 10);
  const from = o && o > r.from ? o : r.from;
  const to = c && c < r.to ? c : r.to;
  return from > to ? 0 : daysBetween({ from, to });
}

export async function totals(storeIds: string[], r: Range): Promise<Totals> {
  let t = { ...EMPTY_TOTALS };
  for (const v of (await totalsByStore(storeIds, r)).values()) t = addTotals(t, v);
  return t;
}

/** Sales series grouped by day / week / month (week start follows the setting). */
export async function salesSeries(storeIds: string[], r: Range, grain: "day" | "week" | "month", weekStart: number, salespersonId?: string) {
  if (storeIds.length === 0) return [];
  // date_trunc('week') starts on Monday; shift so the configured start day is used.
  const shift = (weekStart + 6) % 7; // days after Monday
  const bucket =
    grain === "day"
      ? Prisma.sql`date`
      : grain === "month"
        ? Prisma.sql`date_trunc('month', date)::date`
        : Prisma.sql`(date_trunc('week', date - ${shift}::int) + ${shift} * interval '1 day')::date`;
  // A salesperson's own series uses invoices only (history has no salesperson).
  const rows = await db.$queryRaw<{ bucket: Date; net: unknown; invoices: unknown; units: unknown }[]>(Prisma.sql`
    SELECT ${bucket} AS bucket, sum(net_total) AS net, count(*) AS invoices, sum(units) AS units
    FROM transactions
    WHERE status = 'COMPLETED' AND store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)} ${sp(salespersonId)} ${salespersonId ? Prisma.empty : noHistory("transactions.")}
    GROUP BY 1 ORDER BY 1`);
  const out = new Map(rows.map((x) => [x.bucket.toISOString().slice(0, 10), { net: n(x.net), invoices: n(x.invoices), units: n(x.units) }]));
  if (!salespersonId) {
    const daily = dailyHistory(await historyRows(storeIds, r), r);
    if (daily.size) {
      const keyOf = (day: string) => {
        if (grain === "day") return day;
        if (grain === "month") return `${day.slice(0, 7)}-01`;
        const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
        const back = (dow - weekStart + 7) % 7;
        return new Date(Date.parse(`${day}T00:00:00Z`) - back * 864e5).toISOString().slice(0, 10);
      };
      for (const [day, v] of daily) {
        const k = keyOf(day);
        const cur = out.get(k) ?? { net: 0, invoices: 0, units: 0 };
        out.set(k, { net: cur.net + v.net, invoices: cur.invoices + v.invoices, units: cur.units + v.units });
      }
    }
  }
  return [...out]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([bucket, v]) => ({ bucket, net: v.net, invoices: Math.round(v.invoices), units: Math.round(v.units) }));
}

export type CategoryRow = { categoryId: string; name: string; net: number; units: number; invoices: number };

export async function byCategory(storeIds: string[], r: Range, salespersonId?: string): Promise<CategoryRow[]> {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ category_id: string; name: string; net: unknown; units: unknown; invoices: unknown }[]>(Prisma.sql`
    SELECT i.category_id, c.name, sum(i.net) AS net, sum(i.quantity) AS units, count(DISTINCT t.id) AS invoices
    FROM transaction_items i
    JOIN transactions t ON t.id = i.transaction_id
    JOIN categories c ON c.id = i.category_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)} ${sp(salespersonId, "t.")} ${salespersonId ? Prisma.empty : noHistory("t.")}
    GROUP BY 1, 2`);
  const out = new Map(rows.map((x) => [x.category_id, { categoryId: x.category_id, name: x.name, net: n(x.net), units: n(x.units), invoices: n(x.invoices) }]));
  if (!salespersonId) {
    const hist = aggregateHistory(await historyRows(storeIds, r), r, (x) => x.categoryId);
    if (hist.size) {
      const names = new Map((await db.category.findMany({ where: { id: { in: [...hist.keys()] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
      for (const [id, h] of hist) {
        const cur = out.get(id) ?? { categoryId: id, name: names.get(id) ?? id, net: 0, units: 0, invoices: 0 };
        out.set(id, { ...cur, net: cur.net + h.net, units: cur.units + Math.round(h.units), invoices: cur.invoices + Math.round(h.invoices) });
      }
    }
  }
  return [...out.values()];
}

export type BrandRow = { brandId: string | null; name: string | null; net: number; units: number; invoices: number };

/** Sales per brand (current product brand; manual history has no brand, so it is not included). */
export async function byBrand(storeIds: string[], r: Range): Promise<BrandRow[]> {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ brand_id: string | null; name: string | null; net: unknown; units: unknown; invoices: unknown }[]>(Prisma.sql`
    SELECT b.id AS brand_id, b.name, sum(i.net) AS net, sum(i.quantity) AS units, count(DISTINCT t.id) AS invoices
    FROM transaction_items i
    JOIN transactions t ON t.id = i.transaction_id
    JOIN products p ON p.id = i.product_id
    LEFT JOIN brands b ON b.id = p.brand_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)}
    GROUP BY 1, 2`);
  return rows.map((x) => ({ brandId: x.brand_id, name: x.name, net: n(x.net), units: n(x.units), invoices: n(x.invoices) }));
}

export type ProductRow = { productId: string; sku: string; name: string; category: string; net: number; units: number; invoices: number };

/** Sales per product. `includeZero` adds active products with no sales in the range. */
export async function byProduct(storeIds: string[], r: Range, includeZero = false, salespersonId?: string): Promise<ProductRow[]> {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ product_id: string; net: unknown; units: unknown; invoices: unknown }[]>(Prisma.sql`
    SELECT i.product_id, sum(i.net) AS net, sum(i.quantity) AS units, count(DISTINCT t.id) AS invoices
    FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)} ${sp(salespersonId, "t.")}
    GROUP BY 1`);
  const sold = new Map(rows.map((x) => [x.product_id, x]));
  const products = await db.product.findMany({
    where: includeZero ? { OR: [{ id: { in: [...sold.keys()] } }, { status: "ACTIVE" }] } : { id: { in: [...sold.keys()] } },
    include: { category: { select: { name: true } } },
  });
  return products.map((p) => {
    const x = sold.get(p.id);
    return { productId: p.id, sku: p.sku, name: p.name, category: p.category.name, net: n(x?.net), units: n(x?.units), invoices: n(x?.invoices) };
  });
}

export type StaffRow = { staffId: string; name: string; isActive: boolean; net: number; invoices: number; units: number };

/** Individual results: attributed to the salesperson on each invoice (never team-split). */
export async function byStaff(storeIds: string[], r: Range): Promise<StaffRow[]> {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ id: string; name: string; active: boolean; net: unknown; invoices: unknown; units: unknown }[]>(Prisma.sql`
    SELECT s.id, s.full_name AS name, s.is_active AS active, sum(t.net_total) AS net, count(*) AS invoices, sum(t.units) AS units
    FROM transactions t JOIN staff s ON s.id = t.salesperson_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)}
    GROUP BY 1, 2, 3`);
  return rows.map((x) => ({ staffId: x.id, name: x.name, isActive: x.active, net: n(x.net), invoices: n(x.invoices), units: n(x.units) }));
}

export type CustomerRow = { key: string | null; net: number; invoices: number; units: number };

export async function byCustomer(storeIds: string[], r: Range, dim: "country" | "city" | "type"): Promise<CustomerRow[]> {
  if (storeIds.length === 0) return [];
  const col = dim === "country" ? Prisma.sql`customer_country` : dim === "city" ? Prisma.sql`customer_city` : Prisma.sql`customer_type`;
  const rows = await db.$queryRaw<{ key: string | null; net: unknown; invoices: unknown; units: unknown }[]>(Prisma.sql`
    SELECT ${col} AS key, sum(net_total) AS net, count(*) AS invoices, sum(units) AS units
    FROM transactions
    WHERE status = 'COMPLETED' AND store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)}
    GROUP BY 1`);
  return rows.map((x) => ({ key: x.key, net: n(x.net), invoices: n(x.invoices), units: n(x.units) }));
}

/**
 * Targets for a range. NET_SALES targets add up across stores and months; with
 * proration DAILY a month that is only partly inside the range contributes
 * value × days-in-range / days-in-month. Returns null when no target exists
 * for any of the months (a missing target is not zero).
 */
export async function salesTargets(
  storeIds: string[],
  r: Range,
  proration: "DAILY" | "NONE",
  where: { scope: "STORE" | "CATEGORY" | "STAFF"; metric?: "NET_SALES" | "UPT" | "ATV" | "SCR" } = { scope: "STORE" },
) {
  const months = monthsInRange(r);
  const rows = await db.salesTarget.findMany({
    where: { storeId: { in: storeIds }, scope: where.scope, metric: where.metric ?? "NET_SALES", month: { in: months.map((m) => d(m.month)) } },
  });
  const factor = new Map(months.map((m) => [m.month, proration === "DAILY" ? m.daysIn / m.daysInMonth : 1]));
  /** keyed by store / category / staff id, plus "_total" */
  const sum = new Map<string, number>();
  for (const t of rows) {
    const f = factor.get(t.month.toISOString().slice(0, 10)) ?? 0;
    const key = where.scope === "CATEGORY" ? t.categoryId! : where.scope === "STAFF" ? t.staffId! : t.storeId;
    sum.set(key, (sum.get(key) ?? 0) + Number(t.value) * f);
    sum.set("_total", (sum.get("_total") ?? 0) + Number(t.value) * f);
  }
  return { byKey: sum, total: sum.get("_total") ?? null, count: rows.length };
}

/** Net sales per category per month (for monthly category performance). */
export async function categoryByMonth(storeIds: string[], r: Range) {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ category_id: string; month: Date; net: unknown; units: unknown }[]>(Prisma.sql`
    SELECT i.category_id, date_trunc('month', t.date)::date AS month, sum(i.net) AS net, sum(i.quantity) AS units
    FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)} ${noHistory("t.")}
    GROUP BY 1, 2`);
  const out = rows.map((x) => ({ categoryId: x.category_id, month: x.month.toISOString().slice(0, 7), net: n(x.net), units: n(x.units) }));
  const hist = await historyRows(storeIds, r);
  const byKey = aggregateHistory(hist, r, (x) => `${x.categoryId}|${x.month.slice(0, 7)}`);
  for (const [k, h] of byKey) {
    const [categoryId, month] = k.split("|");
    const cur = out.find((o) => o.categoryId === categoryId && o.month === month);
    if (cur) {
      cur.net += h.net;
      cur.units += Math.round(h.units);
    } else out.push({ categoryId, month, net: h.net, units: Math.round(h.units) });
  }
  return out;
}

/** Customer country mix per month (invoice counts and net). */
export async function countryByMonth(storeIds: string[], r: Range) {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ month: Date; country: string | null; net: unknown; invoices: unknown }[]>(Prisma.sql`
    SELECT date_trunc('month', date)::date AS month, customer_country AS country, sum(net_total) AS net, count(*) AS invoices
    FROM transactions
    WHERE status = 'COMPLETED' AND store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)}
    GROUP BY 1, 2`);
  return rows.map((x) => ({ month: x.month.toISOString().slice(0, 7), country: x.country, net: n(x.net), invoices: n(x.invoices) }));
}

/**
 * Store-level ratio targets (UPT, ATV, SCR) for the months of a range: the plain
 * mean of the targets set for the selected stores (null when none is set).
 */
export async function ratioTargets(storeIds: string[], r: Range): Promise<{ upt: number | null; atv: number | null; scr: number | null }> {
  if (storeIds.length === 0) return { upt: null, atv: null, scr: null };
  const months = monthsInRange(r).map((m) => d(m.month));
  const rows = await db.salesTarget.findMany({ where: { storeId: { in: storeIds }, scope: "STORE", metric: { in: ["UPT", "ATV", "SCR"] }, month: { in: months } }, select: { metric: true, value: true } });
  const mean = (m: string) => {
    const v = rows.filter((x) => x.metric === m).map((x) => Number(x.value));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  return { upt: mean("UPT"), atv: mean("ATV"), scr: mean("SCR") };
}
