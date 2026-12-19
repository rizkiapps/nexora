/**
 * KPI formulas — the single definition used by the dashboard, analytics pages
 * and (Phase 5) exports.
 *
 * Every ratio is computed from period TOTALS, never by averaging daily ratios.
 * A zero or missing denominator gives `null`, which the UI shows as "N/A".
 * Traffic-based KPIs (SCR, EPT) only use days whose traffic was entered, so a
 * missing day never counts as zero visitors; coverage is reported alongside.
 */

export type Totals = {
  net: number; // currency units
  gross: number;
  discount: number;
  invoices: number;
  units: number;
  /** Traffic, summed over days that have a traffic entry. */
  traffic: number;
  /** Invoices and net sales on days that have a traffic entry (for SCR/EPT). */
  invoicesOnTrafficDays: number;
  netOnTrafficDays: number;
  grossOnTrafficDays: number;
  /** Store-days with traffic entered vs store-days open in the range. */
  trafficDays: number;
  storeDays: number;
  /**
   * Part of `net` that comes from manual sales history entered without an invoice
   * (or unit) count. Excluded from ATV / AUR so those ratios stay totals-based.
   */
  netWithoutInvoices: number;
  netWithoutUnits: number;
};

export const EMPTY_TOTALS: Totals = {
  net: 0, gross: 0, discount: 0, invoices: 0, units: 0, traffic: 0,
  invoicesOnTrafficDays: 0, netOnTrafficDays: 0, grossOnTrafficDays: 0, trafficDays: 0, storeDays: 0,
  netWithoutInvoices: 0, netWithoutUnits: 0,
};

export type KpiConventions = {
  ept: "NET_SALES_PER_TRAFFIC" | "GROSS_SALES_PER_TRAFFIC";
  aur: "NET_SALES_PER_UNIT" | "GROSS_SALES_PER_UNIT";
};

export const ratio = (a: number, b: number) => (b > 0 && Number.isFinite(a) ? a / b : null);
export const pct = (a: number, b: number) => (b > 0 && Number.isFinite(a) ? (a / b) * 100 : null);
/** Growth % = (current − previous) / previous × 100. Null when previous ≤ 0. */
export const growth = (cur: number | null, prev: number | null) => (cur === null || prev === null || prev <= 0 ? null : ((cur - prev) / prev) * 100);

export type Kpis = {
  net: number;
  gross: number;
  discount: number;
  discountRate: number | null; // discount / gross %
  invoices: number;
  units: number;
  traffic: number | null; // null when no traffic entered at all
  trafficCoverage: number | null; // % of store-days with traffic entered
  scr: number | null; // invoices / traffic %
  upt: number | null; // units / invoices
  atv: number | null; // net / invoices
  aur: number | null; // net (or gross) / units
  ept: number | null; // net (or gross) / traffic
};

export function computeKpis(x: Totals, c: KpiConventions): Kpis {
  const hasTraffic = x.trafficDays > 0;
  return {
    net: x.net,
    gross: x.gross,
    discount: x.discount,
    discountRate: pct(x.discount, x.gross),
    invoices: x.invoices,
    units: x.units,
    traffic: hasTraffic ? x.traffic : null,
    trafficCoverage: pct(x.trafficDays, x.storeDays),
    scr: hasTraffic ? pct(x.invoicesOnTrafficDays, x.traffic) : null,
    upt: ratio(x.units, x.invoices),
    atv: ratio(x.net - x.netWithoutInvoices, x.invoices),
    aur: ratio(c.aur === "GROSS_SALES_PER_UNIT" ? x.gross : x.net - x.netWithoutUnits, x.units),
    ept: hasTraffic ? ratio(c.ept === "GROSS_SALES_PER_TRAFFIC" ? x.grossOnTrafficDays : x.netOnTrafficDays, x.traffic) : null,
  };
}

export function addTotals(a: Totals, b: Totals): Totals {
  const o = { ...a };
  for (const k of Object.keys(o) as (keyof Totals)[]) o[k] = a[k] + b[k];
  return o;
}

/** Achievement % = actual / target × 100 (null without a target). */
export const achievement = (actual: number | null, target: number | null) => (actual === null || target === null || target <= 0 ? null : (actual / target) * 100);
