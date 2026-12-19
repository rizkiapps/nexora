import { AlertTriangle, CheckCircle2, TrendingDown } from "lucide-react";
import type { Diagnosis } from "@/lib/kpi/diagnosis";
import { fmtNum, fmtPct, fmtRp } from "@/lib/kpi/format";
import type { Locale, T } from "@/lib/i18n";
import { Card } from "./Kpi";

/** KPI shortfalls with their rupiah impact and the actions to take (server-rendered). */
export function DiagnosisCard({ items, locale, t, className = "" }: { items: Diagnosis[]; locale: Locale; t: T; className?: string }) {
  const value = (d: Diagnosis, v: number) =>
    d.kpi === "scr" ? fmtPct(locale, v, 2) : d.kpi === "upt" ? fmtNum(locale, v, 2) : d.kpi === "traffic" ? fmtNum(locale, v) : fmtRp(locale, v);
  return (
    <Card title={t("diag.title")} className={className}>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 py-3 text-[13px] text-pos">
          <CheckCircle2 size={16} aria-hidden /> {t("diag.allGood")}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {items.map((d) => (
            <li key={d.kpi} className="rounded-xl border border-line p-4">
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${d.kpi === "net" ? "bg-neg-soft text-neg" : "bg-warn-soft text-warn"}`}>
                  {d.kpi === "net" ? <TrendingDown size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="text-[14px] font-semibold">{t(`diag.kpi.${d.kpi}` as never)}</h3>
                    <span className="text-[12px] font-semibold text-neg tabular-nums">{fmtPct(locale, d.gapPct, 1)}</span>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-muted">
                    {t("diag.versus", { actual: value(d, d.actual) ?? "", bench: value(d, d.benchmark) ?? "", kind: t(`diag.bench.${d.benchmarkKind}` as never) })}
                  </p>
                  <p className="mt-2 text-[13px]">
                    <span className="font-semibold">{t("diag.impact")}:</span> {t(`diag.impact.${d.kpi}` as never, { rp: fmtRp(locale, d.impact) ?? "" })}
                  </p>
                  {d.perDayNeeded ? <p className="mt-1 text-[12.5px] text-muted">{t("diag.perDay", { rp: fmtRp(locale, d.perDayNeeded) ?? "" })}</p> : null}
                  <p className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-muted">{t("diag.actions")}</p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[13px]">
                    {d.actions.map((a) => (
                      <li key={a}>{t(a as never)}</li>
                    ))}
                  </ol>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11.5px] text-faint">{t("diag.note")}</p>
    </Card>
  );
}
