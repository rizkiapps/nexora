import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { snapshot, trend } from "@/lib/kpi/report";
import { ratioTargets, salesTargets } from "@/lib/kpi/engine";
import { diagnose } from "@/lib/kpi/diagnosis";
import { daysBetween } from "@/lib/kpi/periods";
import { DiagnosisCard } from "@/components/analytics/DiagnosisCard";
import { achievement, computeKpis, growth } from "@/lib/kpi/formulas";
import { fmtNum, fmtPct, fmtRange, fmtRp, fmtRpCompact } from "@/lib/kpi/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar } from "@/components/analytics/FilterBar";
import { Card, Delta } from "@/components/analytics/Kpi";
import { TrendChart } from "@/components/analytics/TrendChart";
import type { Kpis } from "@/lib/kpi/formulas";

export const metadata: Metadata = { title: "KPI & Performance Analytics" };

type Row = { key: keyof Kpis; label: string; fmt: (v: number | null) => string | null; invert?: boolean; title?: string };

export default async function KpiPage({ searchParams }: PageProps<"/kpi">) {
  await requirePermission("kpi", "view");
  const { t, locale } = await getT();
  const f = await resolveFilter(await searchParams, "month");
  const p = f.period;
  const [s, series, storeTargets, rt] = await Promise.all([snapshot(f), trend(f, locale), salesTargets(f.storeIds, p.current, f.proration), ratioTargets(f.storeIds, p.current)]);
  const remainingDays = p.full.to > p.current.to ? daysBetween({ from: p.current.to, to: p.full.to }) - 1 : 0;
  const diagnosis = diagnose({ cur: s.cur, ly: s.ly, targets: { net: s.target, scr: rt.scr, upt: rt.upt, atv: rt.atv }, remainingDays });
  const na = t("common.na");

  const rows: Row[] = [
    { key: "net", label: t("kpi.netSales"), fmt: (v) => fmtRp(locale, v) },
    { key: "invoices", label: t("kpi.invoices"), fmt: (v) => fmtNum(locale, v) },
    { key: "units", label: t("kpi.units"), fmt: (v) => fmtNum(locale, v) },
    { key: "traffic", label: t("kpi.traffic"), fmt: (v) => fmtNum(locale, v) },
    { key: "scr", label: "SCR", title: t("kpi.scrFull"), fmt: (v) => fmtPct(locale, v, 2) },
    { key: "upt", label: "UPT", title: t("kpi.uptFull"), fmt: (v) => fmtNum(locale, v, 2) },
    { key: "atv", label: "ATV", title: t("kpi.atvFull"), fmt: (v) => fmtRp(locale, v) },
    { key: "aur", label: "AUR", title: t("kpi.aurFull"), fmt: (v) => fmtRp(locale, v) },
    { key: "ept", label: "EPT", title: t("kpi.eptFull"), fmt: (v) => fmtRp(locale, v) },
    { key: "discountRate", label: t("kpi.discountRate"), fmt: (v) => fmtPct(locale, v), invert: true },
  ];

  // Store comparison: each store's KPIs over the same period, ranked by net sales.
  const storeRows = f.stores
    .filter((st) => f.storeIds.includes(st.id))
    .map((st) => {
      const tot = s.byStore.get(st.id);
      const k = tot ? computeKpis(tot, f.conventions) : null;
      const tg = storeTargets.byKey.get(st.id) ?? null;
      return { st, k, tg, ach: achievement(k?.net ?? null, tg) };
    })
    .sort((a, b) => (b.k?.net ?? 0) - (a.k?.net ?? 0));

  return (
    <>
      <PageHeader num="03" title={t("nav.m03")} subtitle={fmtRange(locale, p.current.from, p.current.to)} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m03") }]} />
      <FilterBar f={f} />

      <div className="mb-5 grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Card title={t("kpi.scorecard")}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>KPI</th>
                  <th className="num">{t("kpi.thisPeriod")}</th>
                  <th className="num">{t("kpi.previous")}</th>
                  <th className="num">{t("kpi.lastYear")}</th>
                  <th>{t("kpi.change")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="font-semibold" title={r.title}>
                      {r.label}
                    </td>
                    <td className="num font-semibold">{r.fmt(s.cur[r.key]) ?? <span className="text-faint">{na}</span>}</td>
                    <td className="num text-muted">{r.fmt(s.prev[r.key]) ?? na}</td>
                    <td className="num text-muted">{r.fmt(s.ly[r.key]) ?? na}</td>
                    <td>
                      <div className="flex flex-col">
                        <Delta value={growth(s.cur[r.key], s.prev[r.key])} label={t("kpi.vsPrev")} invert={r.invert} na={na} />
                        <Delta value={growth(s.cur[r.key], s.ly[r.key])} label={t("kpi.vsLy")} invert={r.invert} na={na} />
                      </div>
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="font-semibold">{t("kpi.achievement")}</td>
                  <td className="num font-semibold">{fmtPct(locale, s.achievement) ?? <span className="text-faint">{na}</span>}</td>
                  <td colSpan={3} className="text-[12px] text-muted">
                    {s.target === null ? t("kpi.noTarget") : `${f.proration === "DAILY" ? t("kpi.targetProrated") : t("kpi.target")}: ${fmtRp(locale, s.target)}`}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] text-faint">
            {t("kpi.periodsNote", {
              prev: fmtRange(locale, p.previous.from, p.previous.to),
              ly: fmtRange(locale, p.lastYear.from, p.lastYear.to),
            })}
          </p>
        </Card>
        <Card title={t("kpi.trend")}>
          <TrendChart data={series} height={320} />
        </Card>
      </div>

      <DiagnosisCard items={diagnosis} locale={locale} t={t} className="mb-5" />

      <Card title={t("kpi.storeComparison")}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t("sales.store")}</th>
                <th className="num">{t("kpi.netSales")}</th>
                <th className="num">{t("kpi.target")}</th>
                <th className="num">{t("kpi.achievement")}</th>
                <th className="num">{t("kpi.invoices")}</th>
                <th className="num">{t("kpi.traffic")}</th>
                <th className="num">SCR</th>
                <th className="num">UPT</th>
                <th className="num">ATV</th>
                <th className="num">AUR</th>
                <th className="num">EPT</th>
              </tr>
            </thead>
            <tbody>
              {storeRows.map(({ st, k, tg, ach }, i) => (
                <tr key={st.id}>
                  <td className="text-muted">{i + 1}</td>
                  <td className="font-semibold">{st.name}</td>
                  <td className="num">{fmtRpCompact(locale, k?.net ?? 0)}</td>
                  <td className="num text-muted">{fmtRpCompact(locale, tg) ?? "—"}</td>
                  <td className="num">{fmtPct(locale, ach) ?? <span className="text-faint">{na}</span>}</td>
                  <td className="num">{fmtNum(locale, k?.invoices ?? 0)}</td>
                  <td className="num">{fmtNum(locale, k?.traffic) ?? <span className="text-faint">{na}</span>}</td>
                  <td className="num">{fmtPct(locale, k?.scr) ?? <span className="text-faint">{na}</span>}</td>
                  <td className="num">{fmtNum(locale, k?.upt, 2) ?? <span className="text-faint">{na}</span>}</td>
                  <td className="num">{fmtRpCompact(locale, k?.atv) ?? <span className="text-faint">{na}</span>}</td>
                  <td className="num">{fmtRpCompact(locale, k?.aur) ?? <span className="text-faint">{na}</span>}</td>
                  <td className="num">{fmtRpCompact(locale, k?.ept) ?? <span className="text-faint">{na}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11.5px] text-faint">{t("kpi.ratioNote")}</p>
      </Card>
    </>
  );
}
