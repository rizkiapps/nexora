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
import { ExportButtons } from "@/components/analytics/ExportButtons";
import { captureStats, customerStats, topCustomers, typeProfiles } from "@/lib/kpi/customers";
import { customerInsights } from "@/lib/customer-insights";
import { can } from "@/lib/auth/current";
import { fmtDate } from "@/lib/i18n";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

export const metadata: Metadata = { title: "Customer Intelligence & Analytics" };

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const user = await requirePermission("customer", "view");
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
  const [cap, cs, top, profiles] = await Promise.all([
    captureStats(f.storeIds, p.current),
    customerStats(f.storeIds, p.current),
    topCustomers(f.storeIds, p.current),
    typeProfiles(f.storeIds, p.current),
  ]);
  const na = t("common.na");
  const totalNet = countries.reduce((a, c) => a + c.net, 0);
  const totalInv = countries.reduce((a, c) => a + c.invoices, 0);
  const known = countries.filter((c) => c.key);
  const capturedInv = known.reduce((a, c) => a + c.invoices, 0);
  const lyMap = new Map(countriesLy.map((c) => [c.key, c.net]));
  const intlNet = known.filter((c) => c.key !== "ID").reduce((a, c) => a + c.net, 0);
  const knownNet = known.reduce((a, c) => a + c.net, 0);

  const foreign = countries.filter((c) => c.key && c.key !== "ID").sort((a, b) => b.net - a.net)[0];
  const insights = customerInsights({
    invoices: cap?.total ?? 0,
    withCountry: cap?.country ?? 0,
    withPhone: cap?.phone ?? 0,
    customers: cs?.customers ?? 0,
    newCustomers: cs?.newCustomers ?? 0,
    repeaters: cs?.repeaters ?? 0,
    types: profiles.filter((x) => x.type).map((x) => ({ type: x.type!, invoices: x.invoices, net: x.net })),
    topForeign: foreign ? { country: foreign.key!, growth: growth(foreign.net, lyMap.get(foreign.key) ?? null) } : null,
  });
  const insightVars = (v: Record<string, number | string>) => {
    const o: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) {
      if (k === "country") o[k] = countryName(String(val), locale);
      else if (k === "hi" || k === "lo") o[k] = t(`cust.${val}` as never);
      else if (k === "hiAtv" || k === "loAtv") o[k] = fmtRpCompact(locale, Number(val)) ?? "";
      else if (k === "x") o[k] = fmtNum(locale, Number(val), 1) ?? "";
      else if (k === "p" || k === "g") o[k] = fmtPct(locale, Number(val), k === "g" ? 1 : 0) ?? "";
      else o[k] = fmtNum(locale, Number(val)) ?? "";
    }
    return o;
  };
  const capRows = cap && cap.total > 0
    ? (["country", "city", "type", "name", "phone"] as const).map((k) => ({ key: k, label: t(`ci.field.${k}` as never), value: cap[k], valueText: fmtPct(locale, pct(cap[k], cap.total), 0) ?? "", sub: `${fmtNum(locale, cap[k])} / ${fmtNum(locale, cap.total)}` }))
    : [];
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
      <PageHeader
        num="13"
        title={t("nav.m13")}
        subtitle={fmtRange(locale, p.current.from, p.current.to)}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m13") }]}
        actions={can(user, "reports", "export") && <ExportButtons kind="customers" qs={f.qs} />}
      />
      <FilterBar f={f} />

      {insights.length > 0 && (
        <Card title={t("ci.insights")} className="mb-5">
          <ul className="grid gap-2.5 lg:grid-cols-2">
            {insights.map((x) => {
              const Icon = x.severity === "warning" ? AlertTriangle : x.severity === "good" ? CheckCircle2 : Info;
              const tone = x.severity === "warning" ? "text-warn bg-warn-soft" : x.severity === "good" ? "text-pos bg-pos-soft" : "text-sapphire bg-[color-mix(in_srgb,var(--sapphire)_12%,transparent)]";
              return (
                <li key={x.key} className="flex gap-3 rounded-xl border border-line p-3">
                  <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tone}`}>
                    <Icon size={16} aria-hidden />
                  </span>
                  <p className="text-[13px] leading-relaxed">{t(x.key as never, insightVars(x.vars))}</p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11.5px] text-faint">{t("ci.insightNote")}</p>
        </Card>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass rounded-2xl p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{t("ci.identified")}</div>
          <div className="mt-1 text-[26px] font-semibold tabular-nums">{fmtNum(locale, cs?.customers ?? 0)}</div>
          <div className="text-[12px] text-muted">
            {t("ci.identifiedHint", { n: fmtNum(locale, cs?.newCustomers ?? 0) ?? "0", r: fmtNum(locale, (cs?.customers ?? 0) - (cs?.newCustomers ?? 0)) ?? "0", avg: fmtRpCompact(locale, ratio(cs?.net ?? 0, cs?.customers ?? 0)) ?? na })}
          </div>
        </div>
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

      <div className="mb-5 grid gap-5 xl:grid-cols-[1fr_1.6fr]">
        <Card title={t("ci.quality")}>
          <BarList empty={t("kpi.noData")} rows={capRows} />
          <p className="mt-3 text-[11.5px] text-faint">{t("ci.qualityNote")}</p>
        </Card>
        <Card title={t("ci.typeProfile")}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("sales.customerType")}</th>
                  <th className="num">{t("kpi.invoices")}</th>
                  <th className="num">{t("kpi.netSales")}</th>
                  <th className="num">ATV</th>
                  <th className="num">UPT</th>
                  <th>{t("ci.topCategory")}</th>
                </tr>
              </thead>
              <tbody>
                {[...profiles]
                  .sort((a, b) => b.net - a.net)
                  .map((x) => (
                    <tr key={x.type ?? "none"}>
                      <td className="font-semibold">{x.type ? t(`cust.${x.type}` as never) : <span className="text-muted">{t("rep.unknown")}</span>}</td>
                      <td className="num">{fmtNum(locale, x.invoices)}</td>
                      <td className="num">{fmtRpCompact(locale, x.net)}</td>
                      <td className="num">{fmtRpCompact(locale, ratio(x.net, x.invoices)) ?? na}</td>
                      <td className="num">{fmtNum(locale, ratio(x.units, x.invoices), 2) ?? na}</td>
                      <td className="text-[12.5px]">{x.topCategory ? `${x.topCategory} (${fmtPct(locale, x.topCategoryShare, 0)})` : "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card title={t("ci.topCustomers")} className="mb-5">
        {top.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted">{t("ci.noIdentified")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("sales.customerName")}</th>
                  <th>{t("sales.phone")}</th>
                  <th>{t("sales.country")}</th>
                  <th className="num">{t("kpi.invoices")}</th>
                  <th className="num">{t("kpi.netSales")}</th>
                  <th>{t("ci.lastPurchase")}</th>
                </tr>
              </thead>
              <tbody>
                {top.map((c, i) => (
                  <tr key={c.id}>
                    <td className="text-muted">{i + 1}</td>
                    <td className="font-semibold">{c.name ?? <span className="text-muted">—</span>}</td>
                    <td className="font-mono text-[12.5px]">{c.phone ?? "—"}</td>
                    <td>{c.country ? countryName(c.country, locale) : "—"}</td>
                    <td className="num">{fmtNum(locale, c.invoices)}</td>
                    <td className="num font-semibold">{fmtRpCompact(locale, c.net)}</td>
                    <td>{fmtDate(locale, c.last)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11.5px] text-faint">{t("ci.privacyNote")}</p>
      </Card>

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
