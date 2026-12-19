import { resolveFilter } from "@/lib/kpi/filter";
import { byBrand, byCategory, categoryByMonth, salesTargets } from "@/lib/kpi/engine";
import { lflForRange } from "@/lib/kpi/report";
import { achievement, growth, pct } from "@/lib/kpi/formulas";
import { shiftMonths } from "@/lib/kpi/periods";
import { fmtNum, fmtPct, fmtRange, fmtRpCompact } from "@/lib/kpi/format";
import type { Locale, T } from "@/lib/i18n";
import { FilterBar } from "@/components/analytics/FilterBar";
import { BarList, Card, Delta } from "@/components/analytics/Kpi";

/** Category Management → Analytics tab. */
export async function CategoryAnalytics({ sp, t, locale }: { sp: Record<string, string | string[] | undefined>; t: T; locale: Locale }) {
  const f = await resolveFilter(sp, "month");
  const p = f.period;
  // Monthly performance: the 12 months ending with the selected period.
  const monthsTo = p.current.to;
  const monthsFrom = shiftMonths(`${monthsTo.slice(0, 7)}-01`, -11);
  const [cur, ly, prev, tg, monthly, brands, lfl] = await Promise.all([
    byCategory(f.storeIds, p.current),
    byCategory(f.storeIds, p.lastYear),
    byCategory(f.storeIds, p.previous),
    salesTargets(f.storeIds, p.current, f.proration, { scope: "CATEGORY" }),
    categoryByMonth(f.storeIds, { from: monthsFrom, to: monthsTo }),
    byBrand(f.storeIds, p.current),
    lflForRange(f, p.current),
  ]);
  // Category LFL: comparable stores only, this period vs the same dates last year
  // (last year includes manual history entered in "Data tahun lalu").
  const comparable = lfl.stores.filter((s) => s.eligible).map((s) => s.storeId);
  const [lflCur, lflLy] = comparable.length ? await Promise.all([byCategory(comparable, p.current), byCategory(comparable, p.lastYear)]) : [[], []];
  const lflLyMap = new Map(lflLy.map((c) => [c.categoryId, c.net]));
  const lflRows = [...new Map([...lflLy, ...lflCur].map((c) => [c.categoryId, c.name]))]
    .map(([id, name]) => {
      const a = lflCur.find((c) => c.categoryId === id)?.net ?? 0;
      const b = lflLyMap.get(id) ?? 0;
      return { id, name, cur: a, ly: b, g: growth(a, b) };
    })
    .sort((a, b) => b.cur - a.cur);
  const lflTotCur = lflRows.reduce((a, r) => a + r.cur, 0);
  const lflTotLy = lflRows.reduce((a, r) => a + r.ly, 0);
  const brandTotal = brands.reduce((a, b) => a + b.net, 0);
  const total = cur.reduce((a, c) => a + c.net, 0);
  const lyMap = new Map(ly.map((c) => [c.categoryId, c]));
  const prevMap = new Map(prev.map((c) => [c.categoryId, c]));
  const rows = [...cur].sort((a, b) => b.net - a.net);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonths(monthsFrom, i).slice(0, 7));
  const mfmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });
  const cell = new Map(monthly.map((m) => [`${m.categoryId}|${m.month}`, m.net]));
  const na = t("common.na");

  return (
    <>
      <FilterBar f={f} />
      <p className="-mt-3 mb-4 text-[12px] text-muted">{fmtRange(locale, p.current.from, p.current.to)}</p>
      <div className="mb-5 grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <Card title={t("cat.contribution")}>
          <BarList
            empty={t("kpi.noData")}
            rows={rows.map((c) => ({ key: c.categoryId, label: c.name, value: c.net, valueText: fmtPct(locale, pct(c.net, total)) ?? "", sub: fmtRpCompact(locale, c.net) ?? "" }))}
          />
        </Card>
        <Card title={t("cat.performance")}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("product.category")}</th>
                  <th className="num">{t("kpi.netSales")}</th>
                  <th className="num">{t("kpi.units")}</th>
                  <th className="num">{t("cat.share")}</th>
                  <th>{t("kpi.change")}</th>
                  <th className="num">{t("kpi.target")}</th>
                  <th className="num">{t("kpi.achievement")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const target = tg.byKey.get(c.categoryId) ?? null;
                  return (
                    <tr key={c.categoryId}>
                      <td className="font-semibold">{c.name}</td>
                      <td className="num">{fmtRpCompact(locale, c.net)}</td>
                      <td className="num">{fmtNum(locale, c.units)}</td>
                      <td className="num">{fmtPct(locale, pct(c.net, total))}</td>
                      <td>
                        <div className="flex flex-col">
                          <Delta value={growth(c.net, prevMap.get(c.categoryId)?.net ?? null)} label={t("kpi.vsPrev")} na={na} />
                          <Delta value={growth(c.net, lyMap.get(c.categoryId)?.net ?? null)} label={t("kpi.vsLy")} na={na} />
                        </div>
                      </td>
                      <td className="num text-muted">{fmtRpCompact(locale, target) ?? "—"}</td>
                      <td className="num">{fmtPct(locale, achievement(c.net, target)) ?? <span className="text-faint">{na}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] text-faint">{t("cat.snapshotNote")}</p>
        </Card>
      </div>
      <div className="mb-5 grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <Card title={t("brand.contribution")}>
          <BarList
            empty={t("kpi.noData")}
            rows={[...brands]
              .sort((a, b) => b.net - a.net)
              .map((b) => ({ key: b.brandId ?? "none", label: b.name ?? t("brand.none"), value: b.net, valueText: fmtPct(locale, pct(b.net, brandTotal)) ?? "", sub: fmtRpCompact(locale, b.net) ?? "" }))}
          />
          <p className="mt-3 text-[11.5px] text-faint">{t("brand.contributionNote")}</p>
        </Card>
        <Card title={t("cat.lfl")}>
          {comparable.length === 0 ? (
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
                  {lflRows.map((r) => (
                    <tr key={r.id}>
                      <td className="font-semibold">{r.name}</td>
                      <td className="num">{fmtRpCompact(locale, r.cur)}</td>
                      <td className="num text-muted">{fmtRpCompact(locale, r.ly)}</td>
                      <td>
                        <Delta value={r.g} label="" na={na} />
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-line">
                    <td className="font-bold">{t("common.total")}</td>
                    <td className="num font-semibold">{fmtRpCompact(locale, lflTotCur)}</td>
                    <td className="num font-semibold text-muted">{fmtRpCompact(locale, lflTotLy)}</td>
                    <td>
                      <Delta value={growth(lflTotCur, lflTotLy)} label="" na={na} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-[11.5px] text-faint">{t("cat.lflNote", { n: comparable.length, total: lfl.stores.length })}</p>
        </Card>
      </div>
      <Card title={t("cat.monthly")}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t("product.category")}</th>
                {months.map((m) => (
                  <th key={m} className="num">
                    {mfmt.format(new Date(`${m}-01T00:00:00Z`))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...new Set(monthly.map((m) => m.categoryId))].map((id) => (
                <tr key={id}>
                  <td className="font-semibold">{rows.find((r) => r.categoryId === id)?.name ?? ly.find((r) => r.categoryId === id)?.name ?? id}</td>
                  {months.map((m) => (
                    <td key={m} className="num text-[12.5px]">
                      {fmtRpCompact(locale, cell.get(`${id}|${m}`) ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
