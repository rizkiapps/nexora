import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { lflForRange, trend } from "@/lib/kpi/report";
import { TrendChart } from "@/components/analytics/TrendChart";
import { byCategory, totalsByStore } from "@/lib/kpi/engine";
import { growth } from "@/lib/kpi/formulas";
import { shiftYears } from "@/lib/kpi/periods";
import { fmtPct, fmtRange, fmtRpCompact } from "@/lib/kpi/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar } from "@/components/analytics/FilterBar";
import { Card, Delta } from "@/components/analytics/Kpi";

export const metadata: Metadata = { title: "Like-for-Like Analytics" };

export default async function LflPage({ searchParams }: PageProps<"/lfl">) {
  await requirePermission("lfl", "view");
  const { t, locale } = await getT();
  const f = await resolveFilter(await searchParams, "month");
  const cur = f.period.current;
  const ly = { from: shiftYears(cur.from, -1), to: shiftYears(cur.to, -1) };
  const [lfl, series] = await Promise.all([lflForRange(f, cur), trend(f, locale)]);
  const comparableIds = lfl.stores.filter((s) => s.eligible).map((s) => s.storeId);
  const [catCur, catLy] = await Promise.all([byCategory(comparableIds, cur), byCategory(comparableIds, ly)]);
  // Total sales (all stores, not like-for-like) for contrast.
  let totCur = 0;
  let totLy = 0;
  const [allCur, allLy] = await Promise.all([totalsByStore(f.storeIds, cur), totalsByStore(f.storeIds, ly)]);
  for (const v of allCur.values()) totCur += v.net;
  for (const v of allLy.values()) totLy += v.net;
  const na = t("common.na");
  const lyMap = new Map(catLy.map((c) => [c.categoryId, c.net]));
  const cats = [...new Set([...catCur.map((c) => c.categoryId), ...catLy.map((c) => c.categoryId)])].map((id) => {
    const c = catCur.find((x) => x.categoryId === id) ?? catLy.find((x) => x.categoryId === id)!;
    const a = catCur.find((x) => x.categoryId === id)?.net ?? 0;
    const b = lyMap.get(id) ?? 0;
    return { id, name: c.name, cur: a, ly: b, g: growth(a, b) };
  });
  cats.sort((a, b) => b.cur - a.cur);

  return (
    <>
      <PageHeader
        num="04"
        title={t("nav.m04")}
        subtitle={`${fmtRange(locale, cur.from, cur.to)} vs ${fmtRange(locale, ly.from, ly.to)}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m04") }]}
      />
      <FilterBar f={f} types={["month", "quarter", "semester", "year", "custom"]} />

      {/* 1. Sales this year vs last year (all selected stores, including manual history). */}
      <h2 className="mb-3 text-[13px] font-bold uppercase tracking-[0.08em] text-muted">{t("lfl.salesSection")}</h2>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("lfl.salesCurrent")}</div>
          <div className="mt-1 text-[24px] font-bold tabular-nums">{fmtRpCompact(locale, totCur)}</div>
          <div className="text-[12px] text-muted">{fmtRange(locale, cur.from, cur.to)}</div>
        </div>
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("lfl.salesLastYear")}</div>
          <div className="mt-1 text-[24px] font-bold tabular-nums">{totLy > 0 ? fmtRpCompact(locale, totLy) : <span className="text-faint">{t("lfl.noLy")}</span>}</div>
          <div className="text-[12px] text-muted">{fmtRange(locale, ly.from, ly.to)}</div>
        </div>
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("lfl.totalGrowth")}</div>
          <div className="mt-1 text-[24px] font-bold tabular-nums">
            {growth(totCur, totLy) === null ? <span className="text-faint">{na}</span> : `${growth(totCur, totLy)! > 0 ? "+" : ""}${fmtPct(locale, growth(totCur, totLy))}`}
          </div>
          <div className="text-[12px] text-muted">{t("lfl.totalHint")}</div>
        </div>
      </div>
      <Card title={t("kpi.trend")} className="mb-3">
        <TrendChart data={series} height={260} />
      </Card>
      {totLy === 0 && <p className="mb-6 text-[12px] text-muted">{t("lfl.enterLy")}</p>}

      {/* 2. Comparable stores (like-for-like). */}
      <h2 className="mb-3 mt-6 text-[13px] font-bold uppercase tracking-[0.08em] text-muted">{t("lfl.storesSection")}</h2>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("kpi.lflGrowth")}</div>
          <div className="mt-1 text-[32px] font-bold tabular-nums">
            {lfl.growth === null ? <span className="text-faint">N/A</span> : `${lfl.growth > 0 ? "+" : ""}${lfl.growth.toFixed(1)}%`}
          </div>
          <div className="text-[12px] text-muted">{t("kpi.lflStores", { n: lfl.comparable, total: lfl.stores.length })}</div>
        </div>
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("lfl.comparableSales")}</div>
          <div className="mt-1 text-[22px] font-semibold tabular-nums">{fmtRpCompact(locale, lfl.cur)}</div>
          <div className="text-[12px] text-muted">
            {t("kpi.lastYear")}: {fmtRpCompact(locale, lfl.ly)}
          </div>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={t("lfl.byStore")}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("sales.store")}</th>
                  <th>{t("lfl.status")}</th>
                  <th className="num">{t("kpi.thisPeriod")}</th>
                  <th className="num">{t("kpi.lastYear")}</th>
                  <th>{t("kpi.change")}</th>
                </tr>
              </thead>
              <tbody>
                {lfl.stores.map((s) => (
                  <tr key={s.storeId}>
                    <td className="font-semibold">{s.name}</td>
                    <td>
                      {s.eligible ? (
                        <span className="badge badge-pos">{t("lfl.comparable")}</span>
                      ) : (
                        <span className="badge badge-muted" title={t(`lfl.reason.${s.reason}` as never)}>
                          {t("lfl.excluded")}: {t(`lfl.reason.${s.reason}` as never)}
                        </span>
                      )}
                    </td>
                    <td className="num">{fmtRpCompact(locale, s.cur)}</td>
                    <td className="num text-muted">{s.ly ? fmtRpCompact(locale, s.ly) : "—"}</td>
                    <td>{s.eligible ? <Delta value={s.growth} label="" na={na} /> : <span className="text-faint">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title={t("lfl.byCategory")}>
          {comparableIds.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">{t("lfl.none")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("product.category")}</th>
                    <th className="num">{t("kpi.thisPeriod")}</th>
                    <th className="num">{t("kpi.lastYear")}</th>
                    <th>{t("kpi.change")}</th>
                  </tr>
                </thead>
                <tbody>
                  {cats.map((c) => (
                    <tr key={c.id}>
                      <td className="font-semibold">{c.name}</td>
                      <td className="num">{fmtRpCompact(locale, c.cur)}</td>
                      <td className="num text-muted">{fmtRpCompact(locale, c.ly)}</td>
                      <td>
                        <Delta value={c.g} label="" na={na} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      <p className="mt-4 text-[12px] text-muted">{t("lfl.rule", { n: Number(f.settings["lfl.minMonthsOpen"]) })}</p>
    </>
  );
}
