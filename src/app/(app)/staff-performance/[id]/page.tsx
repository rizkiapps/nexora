import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current";
import { staffWhere } from "@/lib/staff-access";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { byCategory, byProduct, byStaff, salesSeries, salesTargets } from "@/lib/kpi/engine";
import { achievement, growth, pct, ratio } from "@/lib/kpi/formulas";
import { shiftMonths } from "@/lib/kpi/periods";
import { fmtNum, fmtPct, fmtRange, fmtRp, fmtRpCompact } from "@/lib/kpi/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar } from "@/components/analytics/FilterBar";
import { AchievementBar, BarList, Card, Delta, KpiTile } from "@/components/analytics/Kpi";

/** Individual scorecard. Everything is attributed by the invoice's salesperson only. */
export const metadata = { title: "Staff scorecard" };

export default async function StaffScorecardPage({ params, searchParams }: PageProps<"/staff-performance/[id]">) {
  await requirePermission("staff_performance", "view");
  const { id } = await params;
  const { t, locale } = await getT();
  const staff = await db.staff.findFirst({ where: { AND: [{ id }, await staffWhere()] } });
  if (!staff) notFound();
  const f = await resolveFilter(await searchParams, "month");
  const p = f.period;
  const monthsFrom = shiftMonths(`${p.current.to.slice(0, 7)}-01`, -11);

  const [all, allPrev, allLy, cats, prods, tg, monthly] = await Promise.all([
    byStaff(f.storeIds, p.current),
    byStaff(f.storeIds, p.previous),
    byStaff(f.storeIds, p.lastYear),
    byCategory(f.storeIds, p.current, id),
    byProduct(f.storeIds, p.current, false, id),
    salesTargets(f.storeIds, p.current, f.proration, { scope: "STAFF" }),
    salesSeries(f.storeIds, { from: monthsFrom, to: p.current.to }, "month", 1, id),
  ]);
  const me = all.find((x) => x.staffId === id) ?? { net: 0, invoices: 0, units: 0 };
  const prev = allPrev.find((x) => x.staffId === id);
  const ly = allLy.find((x) => x.staffId === id);
  const teamNet = all.reduce((a, x) => a + x.net, 0);
  const team = { net: teamNet, invoices: all.reduce((a, x) => a + x.invoices, 0), units: all.reduce((a, x) => a + x.units, 0) };
  const target = tg.byKey.get(id) ?? null;
  const rank = [...all].sort((a, b) => b.net - a.net).findIndex((x) => x.staffId === id) + 1;
  const na = t("common.na");
  const catTotal = cats.reduce((a, c) => a + c.net, 0);
  const prodTotal = prods.reduce((a, c) => a + c.net, 0);
  const mfmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });
  const mMap = new Map(monthly.map((m) => [m.bucket.slice(0, 7), m]));
  const months = Array.from({ length: 12 }, (_, i) => shiftMonths(monthsFrom, i).slice(0, 7));

  const dd = (a: number | null | undefined, b: number | null | undefined) => (
    <>
      <Delta value={growth(a ?? null, b ?? null)} label={t("kpi.vsPrev")} na={na} />
    </>
  );

  return (
    <>
      <PageHeader
        num="07"
        title={staff.fullName}
        subtitle={`${t("staffp.scorecard")} · ${fmtRange(locale, p.current.from, p.current.to)}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m07"), href: `/staff-performance?${f.qs}` }, { label: staff.fullName }]}
        actions={rank > 0 ? <span className="badge badge-gold">{t("staffp.rank", { n: rank, total: all.length })}</span> : undefined}
      />
      <FilterBar f={f} />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile label={t("kpi.netSales")} value={fmtRpCompact(locale, me.net)} deltas={dd(me.net, prev?.net)} title={fmtRp(locale, me.net) ?? ""} />
        <KpiTile label={t("kpi.invoices")} value={fmtNum(locale, me.invoices)} deltas={dd(me.invoices, prev?.invoices)} />
        <KpiTile label={t("kpi.units")} value={fmtNum(locale, me.units)} deltas={dd(me.units, prev?.units)} />
        <KpiTile label={t("staffp.contribution")} value={fmtPct(locale, pct(me.net, teamNet))} hint={t("staffp.contributionHint")} />
        <KpiTile label="UPT" value={fmtNum(locale, ratio(me.units, me.invoices), 2)} hint={`${t("staffp.storeAvg")}: ${fmtNum(locale, ratio(team.units, team.invoices), 2) ?? na}`} />
        <KpiTile label="ATV" value={fmtRpCompact(locale, ratio(me.net, me.invoices))} hint={`${t("staffp.storeAvg")}: ${fmtRpCompact(locale, ratio(team.net, team.invoices)) ?? na}`} />
        <KpiTile label="AUR" value={fmtRpCompact(locale, ratio(me.net, me.units))} hint={`${t("staffp.storeAvg")}: ${fmtRpCompact(locale, ratio(team.net, team.units)) ?? na}`} />
        <KpiTile label={t("kpi.vsLy")} value={fmtPct(locale, growth(me.net, ly?.net ?? null))} hint={`${t("kpi.netSales")} ${t("kpi.lastYear").toLowerCase()}: ${fmtRpCompact(locale, ly?.net ?? 0)}`} />
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Card title={t("kpi.target")}>
          <div className="mb-3 text-[13px]">
            {target === null ? <span className="text-faint">{t("kpi.noTarget")}</span> : <span className="font-semibold">{fmtRp(locale, target)}</span>}
          </div>
          <AchievementBar value={achievement(me.net, target)} label={t("kpi.achievement")} />
        </Card>
        <Card title={t("staffp.categoryContribution")}>
          <BarList
            empty={t("kpi.noData")}
            rows={[...cats].sort((a, b) => b.net - a.net).map((c) => ({ key: c.categoryId, label: c.name, value: c.net, valueText: fmtPct(locale, pct(c.net, catTotal)) ?? "", sub: fmtRpCompact(locale, c.net) ?? "" }))}
          />
        </Card>
        <Card title={t("staffp.productContribution")}>
          <BarList
            empty={t("kpi.noData")}
            rows={[...prods]
              .sort((a, b) => b.net - a.net)
              .slice(0, 6)
              .map((x) => ({ key: x.productId, label: x.name, value: x.net, valueText: fmtPct(locale, pct(x.net, prodTotal)) ?? "", sub: `${fmtNum(locale, x.units)} ${t("kpi.unitsShort")}` }))}
          />
        </Card>
      </div>

      <Card title={t("staffp.monthly")}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t("target.month")}</th>
                <th className="num">{t("kpi.netSales")}</th>
                <th className="num">{t("kpi.invoices")}</th>
                <th className="num">{t("kpi.units")}</th>
                <th className="num">UPT</th>
                <th className="num">ATV</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => {
                const x = mMap.get(m);
                return (
                  <tr key={m}>
                    <td>{mfmt.format(new Date(`${m}-01T00:00:00Z`))}</td>
                    <td className="num">{fmtRpCompact(locale, x?.net ?? 0)}</td>
                    <td className="num">{fmtNum(locale, x?.invoices ?? 0)}</td>
                    <td className="num">{fmtNum(locale, x?.units ?? 0)}</td>
                    <td className="num">{fmtNum(locale, ratio(x?.units ?? 0, x?.invoices ?? 0), 2) ?? na}</td>
                    <td className="num">{fmtRpCompact(locale, ratio(x?.net ?? 0, x?.invoices ?? 0)) ?? na}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11.5px] text-faint">{t("staffp.note")}</p>
      </Card>
    </>
  );
}
