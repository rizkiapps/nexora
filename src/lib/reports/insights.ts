/**
 * Management insights — rule-based, computed from saved figures only.
 *
 * Each insight states an observation and carries the numbers behind it. They
 * describe WHAT changed (and an exact arithmetic split, e.g. net = invoices × ATV),
 * never WHY: a cause is not inferred from sales data. This structured list is
 * also the foundation for any later narrative layer (e.g. an AI summary), which
 * must only rephrase these facts.
 */
import { growth, type Kpis } from "@/lib/kpi/formulas";

export type InsightSeverity = "critical" | "warning" | "good" | "info";

export type InsightKind =
  | "salesUp"
  | "salesDown"
  | "noLyBase"
  | "drivers"
  | "targetAchieved"
  | "targetClose"
  | "targetBehind"
  | "noTarget"
  | "lflUp"
  | "lflDown"
  | "bestStore"
  | "worstStore"
  | "categoryGain"
  | "categoryLoss"
  | "scrLow"
  | "scrChange"
  | "trafficCoverage"
  | "discountUp"
  | "discountDown";

export type Insight = {
  kind: InsightKind;
  severity: InsightSeverity;
  /** Raw numbers (rupiah, %, counts) — formatted by the presentation layer. */
  values: Record<string, number | null>;
  /** Names of stores / categories the insight is about. */
  names: Record<string, string>;
};

export type InsightInput = {
  cur: Kpis;
  ly: Kpis;
  /** % of (prorated) target; null when no target exists */
  achievement: number | null;
  lfl: { growth: number | null; comparable: number; cur: number; ly: number };
  stores: { name: string; net: number; ly: number }[];
  categories: { name: string; net: number; ly: number }[];
  th: { declinePct: number; scrMinPct: number; paceWarnPct: number; coverageMinPct: number };
};

const ORDER: Record<InsightSeverity, number> = { critical: 0, warning: 1, good: 2, info: 3 };

export function deriveInsights(x: InsightInput): Insight[] {
  const out: Insight[] = [];
  const push = (kind: InsightKind, severity: InsightSeverity, values: Insight["values"] = {}, names: Insight["names"] = {}) => out.push({ kind, severity, values, names });
  const { cur, ly, th } = x;

  // 1. Sales vs the same dates last year.
  const g = growth(cur.net, ly.net);
  if (g === null) {
    if (cur.net > 0) push("noLyBase", "info", { cur: cur.net });
  } else if (g >= 0) push("salesUp", "good", { growth: g, cur: cur.net, ly: ly.net });
  else push("salesDown", g <= -th.declinePct ? "critical" : "warning", { growth: g, cur: cur.net, ly: ly.net });

  // 2. Exact split of that change: net = invoices × ATV, ATV = UPT × AUR (net-based AUR).
  if (g !== null && cur.invoices > 0 && ly.invoices > 0) {
    push("drivers", "info", {
      invoices: growth(cur.invoices, ly.invoices),
      atv: growth(cur.atv, ly.atv),
      upt: growth(cur.upt, ly.upt),
      unitValue: growth(cur.units > 0 ? cur.net / cur.units : null, ly.units > 0 ? ly.net / ly.units : null),
    });
  }

  // 3. Target achievement (target prorated per Settings).
  if (x.achievement === null) push("noTarget", "info");
  else if (x.achievement >= 100) push("targetAchieved", "good", { achievement: x.achievement });
  else if (x.achievement >= th.paceWarnPct) push("targetClose", "info", { achievement: x.achievement });
  else push("targetBehind", x.achievement < th.paceWarnPct - 15 ? "critical" : "warning", { achievement: x.achievement });

  // 4. Like-for-like (comparable stores only).
  if (x.lfl.growth !== null) push(x.lfl.growth >= 0 ? "lflUp" : "lflDown", x.lfl.growth >= 0 ? "good" : "warning", { growth: x.lfl.growth, stores: x.lfl.comparable });

  // 5. Best / weakest store growth vs last year (stores with a last-year base only).
  const sg = x.stores.filter((s) => s.ly > 0).map((s) => ({ ...s, g: growth(s.net, s.ly)! }));
  if (sg.length >= 2) {
    sg.sort((a, b) => b.g - a.g);
    const best = sg[0];
    const worst = sg[sg.length - 1];
    push("bestStore", best.g >= 0 ? "good" : "info", { growth: best.g, cur: best.net }, { store: best.name });
    if (worst.g < best.g) push("worstStore", worst.g < 0 ? "warning" : "info", { growth: worst.g, cur: worst.net }, { store: worst.name });
  }

  // 6. Categories that moved the most in rupiah (largest absolute gain / loss).
  const cm = x.categories.map((c) => ({ ...c, change: c.net - c.ly }));
  const gain = cm.filter((c) => c.change > 0).sort((a, b) => b.change - a.change)[0];
  const loss = cm.filter((c) => c.change < 0).sort((a, b) => a.change - b.change)[0];
  if (gain) push("categoryGain", "good", { change: gain.change, growth: growth(gain.net, gain.ly) }, { category: gain.name });
  if (loss) push("categoryLoss", "warning", { change: loss.change, growth: growth(loss.net, loss.ly) }, { category: loss.name });

  // 7. Conversion and the traffic data behind it.
  if (cur.scr !== null) {
    if (cur.scr < th.scrMinPct) push("scrLow", "warning", { scr: cur.scr, min: th.scrMinPct });
    else if (ly.scr !== null) push("scrChange", cur.scr >= ly.scr ? "good" : "info", { scr: cur.scr, ly: ly.scr, points: cur.scr - ly.scr });
  }
  if (cur.trafficCoverage !== null && cur.trafficCoverage < th.coverageMinPct) push("trafficCoverage", "info", { coverage: cur.trafficCoverage });

  // 8. Discount rate moved by at least one percentage point.
  if (cur.discountRate !== null && ly.discountRate !== null) {
    const d = cur.discountRate - ly.discountRate;
    if (d >= 1) push("discountUp", "warning", { rate: cur.discountRate, points: d });
    else if (d <= -1) push("discountDown", "info", { rate: cur.discountRate, points: d });
  }

  return out.map((v, i) => ({ v, i })).sort((a, b) => ORDER[a.v.severity] - ORDER[b.v.severity] || a.i - b.i).map((o) => o.v);
}
