import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { byCustomer, countryByMonth } from "@/lib/kpi/engine";
import { growth, pct, ratio } from "@/lib/kpi/formulas";
import { shiftMonths } from "@/lib/kpi/periods";
import { fmtNum, fmtPct, fmtRange, fmtRpCompact } from "@/lib/kpi/format";
import { countryName } from "@/lib/countries";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar } from "@/components/analytics/FilterBar";
import { BarList, Card, Delta } from "@/components/analytics/Kpi";

export const metadata: Metadata = { title: "Customer Intelligence" };

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  await requirePermission("customer", "view");
  const { t, locale } = await getT();
  const f = await resolveFilter(await searchParams, "month");
  const p = f.period;
  const monthsFrom = shiftMonths(`${p.current.to.slice(0, 7)}-01`, -11);
  const [countries, countriesLy, cities, types, monthly] = await Promise.all([
    byCustomer(f.storeIds, p.current, "country"),
    byCustomer(f.storeIds, p.lastYear, "country"),
    byCustomer(f.storeIds, p.current, "city"),
    byCustomer(f.storeIds, p.current, "type"),
    countryByMonth(f.storeIds, { from: monthsFrom, to: p.current.to }),
  ]);
  const na = t("common.na");
  const totalNet = countries.reduce((a, c) => a + c.net, 0);
  const totalInv = countries.reduce((a, c) => a + c.invoices, 0);
  const known = countries.filter((c) => c.key);
  const capturedInv = known.reduce((a, c) => a + c.invoices, 0);
  const lyMap = new Map(countriesLy.map((c) => [c.key, c.net]));
  const intlNet = known.filter((c) => c.key !== "ID").reduce((a, c) => a + c.net, 0);
  const knownNet = known.reduce((a, c) => a + c.net, 0);

  const months = Array.from({ length: 12 }, (_, i) => shiftMonths(monthsFrom, i).slice(0, 7));
  const mfmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });
  const monthRows = months.map((m) => {
    const rows = monthly.filter((x) => x.month === m);
    const inv = rows.reduce((a, x) => a + x.invoices, 0);
    const kn = rows.filter((x) => x.country);
    const knNet = kn.reduce((a, x) => a + x.net, 0);
    const intl = kn.filter((x) => x.country !== "ID").reduce((a, x) => a + x.net, 0);
    const top = kn.filter((x) => x.country !== "ID").sort((a, b) => b.net - a.net)[0];
    return { m, inv, captured: pct(kn.reduce((a, x) => a + x.invoices, 0), inv), intlShare: pct(intl, knNet), top: top?.country ?? null };
  });

  return (
    <>
      <PageHeader title={t("nav.customer")} subtitle={fmtRange(locale, p.current.from, p.current.to)} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.customer") }]} />
      <FilterBar f={f} />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("cust2.captured")}</div>
          <div className="mt-1 text-[26px] font-semibold tabular-nums">{fmtPct(locale, pct(capturedInv, totalInv), 0) ?? na}</div>
          <div className="text-[12px] text-muted">{t("cust2.capturedHint", { n: fmtNum(locale, capturedInv) ?? "0", total: fmtNum(locale, totalInv) ?? "0" })}</div>
        </div>
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("cust2.intlShare")}</div>
          <div className="mt-1 text-[26px] font-semibold tabular-nums">{fmtPct(locale, pct(intlNet, knownNet)) ?? na}</div>
          <div className="text-[12px] text-muted">{t("cust2.intlHint")}</div>
        </div>
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("cust2.countries")}</div>
          <div className="mt-1 text-[26px] font-semibold tabular-nums">{known.length}</div>
          <div className="text-[12px] text-muted">{t("cust2.countriesHint")}</div>
        </div>
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Card title={t("cust2.top10Countries")}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("sales.country")}</th>
                  <th className="num">{t("kpi.netSales")}</th>
                  <th className="num">{t("cat.share")}</th>
                  <th className="num">{t("kpi.invoices")}</th>
                  <th className="num">ATV</th>
                  <th>{t("kpi.vsLy")}</th>
                </tr>
              </thead>
              <tbody>
                {[...known]
                  .sort((a, b) => b.net - a.net)
                  .slice(0, 10)
                  .map((c, i) => (
                    <tr key={c.key}>
                      <td className="text-muted">{i + 1}</td>
                      <td className="font-semibold">{countryName(c.key, locale)}</td>
                      <td className="num">{fmtRpCompact(locale, c.net)}</td>
                      <td className="num">{fmtPct(locale, pct(c.net, totalNet))}</td>
                      <td className="num">{fmtNum(locale, c.invoices)}</td>
                      <td className="num">{fmtRpCompact(locale, ratio(c.net, c.invoices))}</td>
                      <td>
                        <Delta value={growth(c.net, lyMap.get(c.key) ?? null)} label="" na={na} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] text-faint">{t("cust2.unknownNote", { p: fmtPct(locale, pct(totalNet - knownNet, totalNet)) ?? "0%" })}</p>
        </Card>
        <div className="space-y-5">
          <Card title={t("cust2.byCity")}>
            <BarList
              empty={t("kpi.noData")}
              rows={cities
                .filter((c) => c.key)
                .sort((a, b) => b.net - a.net)
                .slice(0, 8)
                .map((c) => ({ key: c.key!, label: c.key, value: c.net, valueText: fmtRpCompact(locale, c.net) ?? "", sub: `${fmtNum(locale, c.invoices)} inv` }))}
            />
          </Card>
          <Card title={t("cust2.byType")}>
            <BarList
              empty={t("kpi.noData")}
              rows={types
                .filter((c) => c.key)
                .sort((a, b) => b.net - a.net)
                .map((c) => ({ key: c.key!, label: t(`cust.${c.key}` as never), value: c.net, valueText: fmtRpCompact(locale, c.net) ?? "", sub: fmtPct(locale, pct(c.net, totalNet)) ?? "" }))}
            />
          </Card>
        </div>
      </div>

      <Card title={t("cust2.monthly")}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t("target.month")}</th>
                <th className="num">{t("kpi.invoices")}</th>
                <th className="num">{t("cust2.captured")}</th>
                <th className="num">{t("cust2.intlShare")}</th>
                <th>{t("cust2.topForeign")}</th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((r) => (
                <tr key={r.m}>
                  <td>{mfmt.format(new Date(`${r.m}-01T00:00:00Z`))}</td>
                  <td className="num">{fmtNum(locale, r.inv)}</td>
                  <td className="num">{fmtPct(locale, r.captured, 0) ?? na}</td>
                  <td className="num">{fmtPct(locale, r.intlShare) ?? na}</td>
                  <td>{r.top ? countryName(r.top, locale) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
