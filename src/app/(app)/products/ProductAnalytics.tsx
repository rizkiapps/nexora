import { resolveFilter } from "@/lib/kpi/filter";
import { byProduct } from "@/lib/kpi/engine";
import { growth, pct } from "@/lib/kpi/formulas";
import { fmtNum, fmtPct, fmtRange, fmtRpCompact } from "@/lib/kpi/format";
import type { Locale, T } from "@/lib/i18n";
import { FilterBar } from "@/components/analytics/FilterBar";
import { BarList, Card, Delta } from "@/components/analytics/Kpi";

/** Product Intelligence → Analytics tab. All numbers come from transaction lines. */
export async function ProductAnalytics({ sp, t, locale }: { sp: Record<string, string | string[] | undefined>; t: T; locale: Locale }) {
  const f = await resolveFilter(sp, "month");
  const p = f.period;
  const [cur, ly] = await Promise.all([byProduct(f.storeIds, p.current, true), byProduct(f.storeIds, p.lastYear)]);
  const total = cur.reduce((a, x) => a + x.net, 0);
  const totalUnits = cur.reduce((a, x) => a + x.units, 0);
  const lyMap = new Map(ly.map((x) => [x.productId, x]));
  const byValue = [...cur].sort((a, b) => b.net - a.net);
  const byQty = [...cur].sort((a, b) => b.units - a.units || b.net - a.net);
  const lowest = [...cur].sort((a, b) => a.units - b.units || a.net - b.net).slice(0, 10);
  const label = (x: { sku: string; name: string }) => (
    <>
      <span className="font-mono text-[12px] text-muted">{x.sku}</span> {x.name}
    </>
  );
  const na = t("common.na");

  return (
    <>
      <FilterBar f={f} />
      <p className="-mt-3 mb-4 text-[12px] text-muted">{fmtRange(locale, p.current.from, p.current.to)}</p>
      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Card title={t("prod.top10Value")}>
          <BarList
            empty={t("kpi.noData")}
            rows={byValue
              .filter((x) => x.net > 0)
              .slice(0, 10)
              .map((x) => ({ key: x.productId, label: label(x), value: x.net, valueText: fmtRpCompact(locale, x.net) ?? "", sub: fmtPct(locale, pct(x.net, total)) ?? "" }))}
          />
        </Card>
        <Card title={t("prod.top10Qty")}>
          <BarList
            empty={t("kpi.noData")}
            rows={byQty
              .filter((x) => x.units > 0)
              .slice(0, 10)
              .map((x) => ({ key: x.productId, label: label(x), value: x.units, valueText: `${fmtNum(locale, x.units)} ${t("kpi.unitsShort")}`, sub: fmtPct(locale, pct(x.units, totalUnits)) ?? "" }))}
          />
        </Card>
      </div>

      <Card title={t("prod.lowest")} className="mb-5">
        <p className="mb-3 rounded-lg bg-warn-soft p-3 text-[12.5px] text-warn">{t("prod.lowestCaveat")}</p>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>{t("product.name")}</th>
                <th>{t("product.category")}</th>
                <th className="num">{t("kpi.units")}</th>
                <th className="num">{t("kpi.netSales")}</th>
              </tr>
            </thead>
            <tbody>
              {lowest.map((x) => (
                <tr key={x.productId}>
                  <td className="font-mono text-[12.5px]">{x.sku}</td>
                  <td>{x.name}</td>
                  <td className="text-muted">{x.category}</td>
                  <td className="num">{x.units === 0 ? <span className="badge badge-muted">{t("prod.noSales")}</span> : fmtNum(locale, x.units)}</td>
                  <td className="num">{fmtRpCompact(locale, x.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={t("prod.skuPerformance")}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>SKU</th>
                <th>{t("product.name")}</th>
                <th>{t("product.category")}</th>
                <th className="num">{t("kpi.netSales")}</th>
                <th className="num">{t("cat.share")}</th>
                <th className="num">{t("kpi.units")}</th>
                <th className="num">{t("prod.mix")}</th>
                <th className="num">{t("kpi.invoices")}</th>
                <th>{t("kpi.vsLy")}</th>
              </tr>
            </thead>
            <tbody>
              {byValue.map((x, i) => (
                <tr key={x.productId}>
                  <td className="text-muted">{i + 1}</td>
                  <td className="font-mono text-[12.5px]">{x.sku}</td>
                  <td>{x.name}</td>
                  <td className="text-muted">{x.category}</td>
                  <td className="num font-semibold">{fmtRpCompact(locale, x.net)}</td>
                  <td className="num">{fmtPct(locale, pct(x.net, total)) ?? na}</td>
                  <td className="num">{fmtNum(locale, x.units)}</td>
                  <td className="num">{fmtPct(locale, pct(x.units, totalUnits)) ?? na}</td>
                  <td className="num">{fmtNum(locale, x.invoices)}</td>
                  <td>
                    <Delta value={growth(x.net, lyMap.get(x.productId)?.net ?? null)} label="" na={na} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
