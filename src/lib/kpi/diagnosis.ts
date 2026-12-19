/**
 * KPI diagnosis: for each KPI that is below its benchmark, the rupiah impact and
 * the actions to take. Pure and deterministic, so it is testable and never invents
 * a cause: impacts come from exact identities of the KPI tree
 *   net = invoices × ATV,  ATV = UPT × AUR,  invoices = traffic × SCR
 * holding the other drivers at their actual values.
 *
 * Benchmark: the target when one is set for that KPI, otherwise the same dates
 * last year (labelled, so the reader knows which).
 */
import type { Kpis } from "./formulas";

export type DiagKpi = "net" | "scr" | "upt" | "atv" | "aur" | "traffic";
export type Benchmark = "target" | "ly";

export type Diagnosis = {
  kpi: DiagKpi;
  actual: number;
  benchmark: number;
  benchmarkKind: Benchmark;
  /** % below the benchmark (negative number). */
  gapPct: number;
  /** Net sales the shortfall cost, in rupiah (≥ 0). */
  impact: number;
  /** Ordered action keys (i18n "diag.act.<kpi>.<n>"). */
  actions: string[];
  /** For net vs target in a running period: rupiah per remaining day to still reach it. */
  perDayNeeded?: number | null;
};

export type DiagInput = {
  cur: Kpis;
  ly: Kpis;
  targets: { net: number | null; scr: number | null; upt: number | null; atv: number | null };
  /** Days left in the period after today (0 when the period is over). */
  remainingDays: number;
};

const ACTIONS: Record<DiagKpi, number> = { net: 3, scr: 3, upt: 3, atv: 3, aur: 2, traffic: 3 };
const actionKeys = (k: DiagKpi) => Array.from({ length: ACTIONS[k] }, (_, i) => `diag.act.${k}.${i + 1}`);

function pick(actual: number | null, target: number | null, ly: number | null): { bench: number; kind: Benchmark } | null {
  if (actual === null) return null;
  if (target !== null && target > 0) return { bench: target, kind: "target" };
  if (ly !== null && ly > 0) return { bench: ly, kind: "ly" };
  return null;
}

export function diagnose(x: DiagInput): Diagnosis[] {
  const { cur, ly, targets } = x;
  const out: Diagnosis[] = [];
  const add = (kpi: DiagKpi, actual: number, b: { bench: number; kind: Benchmark }, impact: number, extra: Partial<Diagnosis> = {}) => {
    if (actual >= b.bench) return;
    out.push({ kpi, actual, benchmark: b.bench, benchmarkKind: b.kind, gapPct: (actual / b.bench - 1) * 100, impact: Math.max(0, impact), actions: actionKeys(kpi), ...extra });
  };

  // Net sales: the whole gap.
  const bn = pick(cur.net, targets.net, ly.net);
  if (bn) {
    const gap = bn.bench - cur.net;
    add("net", cur.net, bn, gap, { perDayNeeded: bn.kind === "target" && x.remainingDays > 0 ? gap / x.remainingDays : null });
  }
  // SCR: missing invoices on the traffic counted × ATV.
  const bs = pick(cur.scr, targets.scr, ly.scr);
  if (bs && cur.scr !== null && cur.traffic !== null && cur.atv !== null) add("scr", cur.scr, bs, (cur.traffic * (bs.bench - cur.scr)) / 100 * cur.atv);
  // UPT: missing units per invoice × invoices × AUR.
  const bu = pick(cur.upt, targets.upt, ly.upt);
  if (bu && cur.upt !== null && cur.aur !== null) add("upt", cur.upt, bu, cur.invoices * (bu.bench - cur.upt) * cur.aur);
  // ATV: missing value per invoice × invoices.
  const ba = pick(cur.atv, targets.atv, ly.atv);
  if (ba && cur.atv !== null) add("atv", cur.atv, ba, cur.invoices * (ba.bench - cur.atv));
  // AUR (no target metric): vs last year, missing value per unit × units.
  const br = pick(cur.aur, null, ly.aur);
  if (br && cur.aur !== null) add("aur", cur.aur, br, cur.units * (br.bench - cur.aur));
  // Traffic (no target metric): vs last year, missing visitors × SCR × ATV.
  const bt = pick(cur.traffic, null, ly.traffic);
  if (bt && cur.traffic !== null && cur.scr !== null && cur.atv !== null) add("traffic", cur.traffic, bt, (bt.bench - cur.traffic) * (cur.scr / 100) * cur.atv);

  // Net first (it is the outcome), then the drivers by rupiah impact.
  return out.sort((a, b) => (a.kpi === "net" ? -1 : b.kpi === "net" ? 1 : b.impact - a.impact));
}
