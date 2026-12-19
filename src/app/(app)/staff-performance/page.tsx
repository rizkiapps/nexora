import Link from "next/link";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { byStaff, salesTargets } from "@/lib/kpi/engine";
import { achievement, growth, pct, ratio } from "@/lib/kpi/formulas";
import { fmtNum, fmtPct, fmtRange, fmtRp, fmtRpCompact } from "@/lib/kpi/format";
import { staffActions } from "@/lib/staff-actions";
import { daysBetween } from "@/lib/kpi/periods";
import { Lightbulb } from "lucide-react";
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
  const remainingDays = p.full.to > p.current.to ? daysBetween({ from: p.current.to, to: p.full.to }) - 1 : 0;
  const actions = staffActions(
    rows.map((x) => ({ staffId: x.staffId, net: x.net, invoices: x.invoices, units: x.units, target: tg.byKey.get(x.staffId) ?? null })),
    { paceWarnPct: Number(f.settings["notify.paceWarnPct"]), remainingDays },
  );
  // Format the numbers each action refers to.
  const fmtVars = (v: Record<string, number>) => ({
    ach: fmtPct(locale, v.ach) ?? "",
    perDay: fmtRp(locale, v.perDay) ?? "",
    upt: fmtNum(locale, v.upt, 2) ?? "",
    atv: fmtRpCompact(locale, v.atv) ?? "",
    teamUpt: fmtNum(locale, v.teamUpt, 2) ?? "",
    teamAtv: fmtRpCompact(locale, v.teamAtv) ?? "",
    teamInvoices: fmtNum(locale, v.teamInvoices, 1) ?? "",
    n: fmtNum(locale, v.n) ?? "",
  });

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

      {rows.length > 0 && (
        <Card title={t("staffa.title")} className="mt-5">
          <ol className="space-y-3">
            {rows.map((x, i) => (
              <li key={x.staffId} className="flex gap-3 rounded-xl border border-line p-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-panel-2 text-[12px] font-bold">{i + 1}</span>
                <div className="min-w-0">
                  <div className="font-semibold">{x.name}</div>
                  <ul className="mt-1 space-y-1 text-[13px]">
                    {(actions.get(x.staffId) ?? []).map((a, k) => (
                      <li key={k} className="flex gap-1.5">
                        <Lightbulb size={14} className="mt-0.5 shrink-0 text-gold" aria-hidden />
                        <span>{t(a.key as never, fmtVars(a.vars))}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[11.5px] text-faint">{t("staffa.note")}</p>
        </Card>
      )}
    </>
  );
}
