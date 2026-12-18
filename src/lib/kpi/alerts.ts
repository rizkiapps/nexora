/**
 * Alert rules. Pure: takes per-store month-to-date figures and thresholds,
 * returns alerts. Evaluated on demand from saved data, so they're never stale.
 */
import { growth, pct } from "./formulas";

export type AlertKind = "targetAchieved" | "behindPace" | "salesDecline" | "lowConversion" | "trafficMissing";
export type Severity = "good" | "warning" | "critical" | "info";

export type StoreMonth = {
  storeId: string;
  storeName: string;
  net: number;
  lyNet: number;
  monthTarget: number | null;
  invoicesOnTrafficDays: number;
  traffic: number;
  trafficDays: number;
  /** days elapsed in the month up to and including today */
  elapsedDays: number;
  daysInMonth: number;
  /** past days (before today) with no traffic entry */
  missingTrafficDays: number;
};

export type Thresholds = { scrMinPct: number; declinePct: number; paceWarnPct: number; trafficMissingDays: number };

export type Alert = { kind: AlertKind; severity: Severity; storeId: string; storeName: string; value: number };

export function evaluateAlerts(rows: StoreMonth[], th: Thresholds): Alert[] {
  const out: Alert[] = [];
  for (const r of rows) {
    const base = { storeId: r.storeId, storeName: r.storeName };
    if (r.monthTarget !== null && r.monthTarget > 0) {
      const ach = (r.net / r.monthTarget) * 100;
      if (ach >= 100) out.push({ ...base, kind: "targetAchieved", severity: "good", value: ach });
      else if (r.elapsedDays >= 3) {
        const projected = ((r.net / r.elapsedDays) * r.daysInMonth * 100) / r.monthTarget;
        if (projected < th.paceWarnPct) out.push({ ...base, kind: "behindPace", severity: projected < th.paceWarnPct - 15 ? "critical" : "warning", value: projected });
      }
    }
    const g = growth(r.net, r.lyNet);
    if (g !== null && g <= -th.declinePct) out.push({ ...base, kind: "salesDecline", severity: g <= -2 * th.declinePct ? "critical" : "warning", value: g });
    const scr = r.trafficDays > 0 ? pct(r.invoicesOnTrafficDays, r.traffic) : null;
    if (scr !== null && scr < th.scrMinPct) out.push({ ...base, kind: "lowConversion", severity: "warning", value: scr });
    if (r.missingTrafficDays > th.trafficMissingDays) out.push({ ...base, kind: "trafficMissing", severity: "info", value: r.missingTrafficDays });
  }
  const order: Record<Severity, number> = { critical: 0, warning: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
