import Link from "next/link";
import type { Metadata } from "next";
import { can, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { snapshot, trend } from "@/lib/kpi/report";
import { byCategory, byProduct, byStaff } from "@/lib/kpi/engine";
import { fmtNum, fmtPct, fmtRange, fmtRp, fmtRpCompact } from "@/lib/kpi/format";
import { pct, ratio } from "@/lib/kpi/formulas";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar } from "@/components/analytics/FilterBar";
import { AchievementBar, BarList, Card, Delta, KpiTile } from "@/components/analytics/Kpi";
import { TrendChart } from "@/components/analytics/TrendChart";

export const metadata: Metadata = { title: "Executive Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const user = await requirePermission("dashboard", "view");
  const { t, locale } = await getT();
  const f = await resolveFilter(await searchParams, "month");
  const r = f.period.current;

  const [s, series, cats, prods, staff] = await Promise.all([
    snapshot(f),
    trend(f, locale),
    byCategory(f.storeIds, r),
    byProduct(f.storeIds, r),
    byStaff(f.storeIds, r),
  ]);
  const na = t("common.na");
  const vp = t("kpi.vsPrev");
  const vly = t("kpi.vsLy");
  const both = (k: keyof typeof s.vsPrev, invert?: boolean) => (
    <>
      <Delta value={s.vsPrev[k]} label={vp} na={na} invert={invert} />
      <Delta value={s.vsLy[k]} label={vly} na={na} invert={invert} />
    </>
  );
  const link = (path: string) => `${path}${path.includes("?") ? "&" : "?"}${f.qs}`;
  const totalCatNet = cats.reduce((a, c) => a + c.net, 0);
  const noSales = s.cur.invoices === 0;

  return (
    <>
      <PageHeader
        num="01"
        title={t("nav.m01")}
        subtitle={`${fmtRange(locale, r.from, r.to)}${f.storeId ? ` · ${f.stores.find((x) => x.id === f.storeId)?.name}` : ` · ${t("kpi.allStores")} (${f.storeIds.length})`}`}
        crumbs={[{ label: t("nav.home") }]}
      />
      <FilterBar f={f} />
      {f.period.toDate && <p className="-mt-3 mb-4 text-[12px] text-muted">{t("kpi.toDate", { d: fmtRange(locale, r.to, r.to) })}</p>}

      {/* Headline */}
      <section className="glass mb-5 grid gap-6 rounded-[22px] p-6 lg:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <div className="text-[12px] font-bold uppercase tracking-[0.1em] text-muted">{t("kpi.netSales")}</div>
          <div className="mt-1 font-[family-name:var(--font-display)] text-[40px] font-bold leading-none tabular-nums" title={fmtRp(locale, s.cur.net) ?? ""}>
            {fmtRpCompact(locale, s.cur.net)}
          </div>
          <div className="mt-2 flex flex-col gap-0.5">{both("net")}</div>
        </div>
        <div className="flex flex-col justify-center gap-3">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-muted">{f.proration === "DAILY" ? t("kpi.targetProrated") : t("kpi.target")}</span>
            <span className="font-semibold tabular-nums">{s.target === null ? <span className="text-faint">{t("kpi.noTarget")}</span> : fmtRpCompact(locale, s.target)}</span>
          </div>
          <AchievementBar value={s.achievement} label={t("kpi.achievement")} />
        </div>
        <div className="flex flex-col justify-center gap-1">
          <div className="text-[12px] font-bold uppercase tracking-[0.1em] text-muted">{t("kpi.lflGrowth")}</div>
          <Link href={link("/lfl")} className="text-[26px] font-semibold tabular-nums hover:underline">
            {s.lfl.growth === null ? <span className="text-faint">N/A</span> : `${s.lfl.growth > 0 ? "+" : ""}${s.lfl.growth.toFixed(1)}%`}
          </Link>
          <div className="text-[12px] text-muted">{t("kpi.lflStores", { n: s.lfl.comparable, total: s.lfl.stores.length })}</div>
        </div>
      </section>

      {/* KPI tiles */}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiTile label={t("kpi.invoices")} value={fmtNum(locale, s.cur.invoices)} deltas={both("invoices")} href={`/sales?from=${r.from}&to=${r.to}${f.storeId ? `&store=${f.storeId}` : ""}`} />
        <KpiTile label={t("kpi.units")} value={fmtNum(locale, s.cur.units)} deltas={both("units")} href={link("/kpi")} />
        <KpiTile
          label={t("kpi.traffic")}
          value={fmtNum(locale, s.cur.traffic)}
          deltas={both("traffic")}
          hint={s.cur.trafficCoverage !== null && s.cur.trafficCoverage < 100 ? t("kpi.coverage", { p: fmtPct(locale, s.cur.trafficCoverage, 0) ?? "" }) : undefined}
          href="/sales/traffic"
        />
        <KpiTile label="SCR" title={t("kpi.scrFull")} value={fmtPct(locale, s.cur.scr)} deltas={both("scr")} href={link("/kpi")} />
        <KpiTile label="UPT" title={t("kpi.uptFull")} value={fmtNum(locale, s.cur.upt, 2)} deltas={both("upt")} href={link("/kpi")} />
        <KpiTile label="ATV" title={t("kpi.atvFull")} value={fmtRpCompact(locale, s.cur.atv)} deltas={both("atv")} href={link("/kpi")} />
        <KpiTile label="AUR" title={t("kpi.aurFull")} value={fmtRpCompact(locale, s.cur.aur)} deltas={both("aur")} href={link("/kpi")} />
        <KpiTile label="EPT" title={t("kpi.eptFull")} value={fmtRpCompact(locale, s.cur.ept)} deltas={both("ept")} href={link("/kpi")} />
        <KpiTile label={t("kpi.discountRate")} value={fmtPct(locale, s.cur.discountRate)} deltas={both("discountRate", true)} />
        <KpiTile label={t("kpi.growthPrev")} value={s.vsPrev.net === null ? null : `${s.vsPrev.net > 0 ? "+" : ""}${s.vsPrev.net.toFixed(1)}%`} hint={`${t("kpi.netSales")} ${vp}`} />
      </div>

      {noSales && <p className="panel mb-5 p-5 text-center text-[13px] text-muted">{t("kpi.noData")}</p>}

      <div className="mb-5 grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card title={t("kpi.trend")} action={<Link href={link("/kpi")} className="text-[12px] font-semibold text-sapphire hover:underline">{t("kpi.seeAll")}</Link>}>
          <TrendChart data={series} />
        </Card>
        <Card title={t("kpi.categoryContribution")} action={<Link href={link("/categories?tab=analytics")} className="text-[12px] font-semibold text-sapphire hover:underline">{t("kpi.seeAll")}</Link>}>
          <BarList
            empty={t("kpi.noData")}
            rows={[...cats]
              .sort((a, b) => b.net - a.net)
              .map((c) => ({ key: c.categoryId, label: c.name, value: c.net, valueText: fmtRpCompact(locale, c.net) ?? "", sub: fmtPct(locale, pct(c.net, totalCatNet)) ?? "" }))}
          />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={t("kpi.topProducts")} action={<Link href={link("/products?tab=analytics")} className="text-[12px] font-semibold text-sapphire hover:underline">{t("kpi.seeAll")}</Link>}>
          <BarList
            empty={t("kpi.noData")}
            rows={[...prods]
              .sort((a, b) => b.net - a.net)
              .slice(0, 5)
              .map((p) => ({
                key: p.productId,
                label: (
                  <>
                    <span className="font-mono text-[12px] text-muted">{p.sku}</span> {p.name}
                  </>
                ),
                value: p.net,
                valueText: fmtRpCompact(locale, p.net) ?? "",
                sub: `${fmtNum(locale, p.units)} ${t("kpi.unitsShort")}`,
              }))}
          />
        </Card>
        {can(user, "staff_performance", "view") && (
          <Card title={t("kpi.staffSummary")} action={<Link href={link("/staff-performance")} className="text-[12px] font-semibold text-sapphire hover:underline">{t("kpi.seeAll")}</Link>}>
            {staff.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-muted">{t("kpi.noData")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>{t("sales.salesperson")}</th>
                      <th className="num">{t("kpi.netSales")}</th>
                      <th className="num">{t("kpi.invoices")}</th>
                      <th className="num">ATV</th>
                      <th className="num">UPT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...staff]
                      .sort((a, b) => b.net - a.net)
                      .slice(0, 5)
                      .map((x, i) => (
                        <tr key={x.staffId}>
                          <td className="text-muted">{i + 1}</td>
                          <td className="font-semibold">{x.name}</td>
                          <td className="num">{fmtRpCompact(locale, x.net)}</td>
                          <td className="num">{fmtNum(locale, x.invoices)}</td>
                          <td className="num">{fmtRpCompact(locale, ratio(x.net, x.invoices)) ?? na}</td>
                          <td className="num">{fmtNum(locale, ratio(x.units, x.invoices), 2) ?? na}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
