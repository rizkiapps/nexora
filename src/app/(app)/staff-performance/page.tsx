import Link from "next/link";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { byStaff, salesTargets } from "@/lib/kpi/engine";
import { achievement, growth, pct, ratio } from "@/lib/kpi/formulas";
import { fmtNum, fmtPct, fmtRange, fmtRpCompact } from "@/lib/kpi/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar } from "@/components/analytics/FilterBar";
import { Card, Delta } from "@/components/analytics/Kpi";

export const metadata: Metadata = { title: "Staff Performance" };

export default async function StaffPerformancePage({ searchParams }: PageProps<"/staff-performance">) {
  await requirePermission("staff_performance", "view");
  const { t, locale } = await getT();
  const f = await resolveFilter(await searchParams, "month");
  const p = f.period;
  const [cur, prev, tg] = await Promise.all([
    byStaff(f.storeIds, p.current),
    byStaff(f.storeIds, p.previous),
    salesTargets(f.storeIds, p.current, f.proration, { scope: "STAFF" }),
  ]);
  const total = cur.reduce((a, x) => a + x.net, 0);
  const prevMap = new Map(prev.map((x) => [x.staffId, x.net]));
  const rows = [...cur].sort((a, b) => b.net - a.net);
  const na = t("common.na");

  return (
    <>
      <PageHeader num="07" title={t("nav.m07")} subtitle={fmtRange(locale, p.current.from, p.current.to)} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m07") }]} />
      <FilterBar f={f} />
      <Card title={t("staffp.ranking")}>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted">{t("kpi.noData")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("sales.salesperson")}</th>
                  <th className="num">{t("kpi.netSales")}</th>
                  <th className="num">{t("cat.share")}</th>
                  <th className="num">{t("kpi.target")}</th>
                  <th className="num">{t("kpi.achievement")}</th>
                  <th className="num">{t("kpi.invoices")}</th>
                  <th className="num">{t("kpi.units")}</th>
                  <th className="num">UPT</th>
                  <th className="num">ATV</th>
                  <th className="num">AUR</th>
                  <th>{t("kpi.vsPrev")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => {
                  const target = tg.byKey.get(x.staffId) ?? null;
                  return (
                    <tr key={x.staffId}>
                      <td className="text-muted">{i + 1}</td>
                      <td>
                        <Link href={`/staff-performance/${x.staffId}?${f.qs}`} className="font-semibold hover:text-sapphire hover:underline">
                          {x.name}
                        </Link>{" "}
                        {!x.isActive && <span className="badge badge-muted">{t("common.inactive")}</span>}
                      </td>
                      <td className="num font-semibold">{fmtRpCompact(locale, x.net)}</td>
                      <td className="num">{fmtPct(locale, pct(x.net, total))}</td>
                      <td className="num text-muted">{fmtRpCompact(locale, target) ?? "—"}</td>
                      <td className="num">{fmtPct(locale, achievement(x.net, target)) ?? <span className="text-faint">{na}</span>}</td>
                      <td className="num">{fmtNum(locale, x.invoices)}</td>
                      <td className="num">{fmtNum(locale, x.units)}</td>
                      <td className="num">{fmtNum(locale, ratio(x.units, x.invoices), 2) ?? na}</td>
                      <td className="num">{fmtRpCompact(locale, ratio(x.net, x.invoices)) ?? na}</td>
                      <td className="num">{fmtRpCompact(locale, ratio(x.net, x.units)) ?? na}</td>
                      <td>
                        <Delta value={growth(x.net, prevMap.get(x.staffId) ?? null)} label="" na={na} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11.5px] text-faint">{t("staffp.note")}</p>
      </Card>
    </>
  );
}
