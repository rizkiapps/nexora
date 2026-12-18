import { fmtNum, fmtPct, fmtRp } from "@/lib/kpi/format";
import type { Locale, T } from "@/lib/i18n";
import type { Insight } from "./insights";

/** Sentence for one insight, with its numbers formatted for the locale. */
export function describeInsight(i: Insight, t: T, locale: Locale): string {
  const na = t("common.na");
  /** "+1,2" / "-1,2" / "0,0": no sign when the value rounds to zero, so "-0,0" never appears. */
  const signed = (v: number | null | undefined, f: (x: number) => string | null) => {
    if (v === null || v === undefined) return na;
    const body = f(Math.abs(v)) ?? na;
    return /[1-9]/.test(body) ? `${v > 0 ? "+" : "-"}${body}` : body;
  };
  const v = i.values;
  const vars: Record<string, string | number> = { ...i.names };
  const rp = (x: number | null | undefined) => fmtRp(locale, x) ?? na;
  const pct = (x: number | null | undefined) => fmtPct(locale, x, 1) ?? na;
  const delta = (x: number | null | undefined) => signed(x, (y) => fmtPct(locale, y, 1));
  const points = (x: number | null | undefined) => signed(x, (y) => fmtNum(locale, y, 1));
  for (const [k, x] of Object.entries(v)) {
    if (k === "growth" || k === "invoices" || k === "atv" || k === "upt" || k === "unitValue") vars[k] = delta(x);
    else if (k === "cur" || k === "ly" || (k === "change" && i.kind.startsWith("category"))) vars[k] = k === "change" ? signed(x, (y) => fmtRp(locale, y)) : rp(x);
    else if (k === "points") vars[k] = points(x);
    else if (k === "stores") vars[k] = x ?? 0;
    else vars[k] = pct(x);
  }
  if (i.kind === "scrChange") vars.ly = pct(v.ly);
  return t(`ins.${i.kind}` as never, vars);
}
