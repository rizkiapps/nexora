import "server-only";
import { db } from "@/lib/db";
import { byCategory, byCustomer, byProduct, byStaff, salesSeries, salesTargets } from "@/lib/kpi/engine";
import { snapshot, grainFor } from "@/lib/kpi/report";
import { achievement, computeKpis, growth, type Kpis } from "@/lib/kpi/formulas";
import { addDays, bucketsFor, lastYearBucket } from "@/lib/kpi/periods";
import { fmtRange } from "@/lib/kpi/format";
import type { AnalyticsFilter } from "@/lib/kpi/filter";
import { stockOnHand, unitsSold } from "@/lib/inventory";
import { classifyStock, suggestedReorder } from "@/lib/ops-rules";
import { countryName } from "@/lib/countries";
import { fmtDate, labelOr, type Locale, type T } from "@/lib/i18n";
import { staffWhere } from "@/lib/staff-access";
import { deriveInsights } from "./insights";
import type { Column, Report, ReportKind, Row, Section } from "./types";

type Ctx = { f: AnalyticsFilter; t: T; locale: Locale; userName: string; sp?: Record<string, string | string[] | undefined> };
type Built = { sections: Section[]; insights?: Report["insights"]; notes?: string[]; title?: string };

const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);
const dt = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Build one report from saved data, for the stores and period in the filter (already authorised). */
export async function buildReport(kind: ReportKind, ctx: Ctx): Promise<Report> {
  const { f, t, locale } = ctx;
  // Stock is a position "as of today"; every other report covers the selected period.
  const p = kind === "inventory" ? { from: f.today, to: f.today } : f.period.current;
  const [built, demo] = await Promise.all([BUILDERS[kind](ctx), hasDemo(f)]);
  const scopeStores = f.stores.filter((s) => f.storeIds.includes(s.id));
  return {
    kind,
    title: built.title ?? t(`rep.k.${kind}` as never),
    scope: f.storeId ? (scopeStores[0]?.name ?? "") : `${t("kpi.allStores")} (${scopeStores.length})`,
    period: fmtRange(locale, p.from, p.to),
    periodFrom: p.from,
    periodTo: p.to,
    generatedAt: new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: f.settings["business.timezone"],
    }).format(new Date()),
    generatedBy: ctx.userName,
    demo,
    sections: built.sections,
    insights: built.insights ?? [],
    notes: [...(built.notes ?? []), t("rep.noteSource")],
  };
}

async function hasDemo(f: AnalyticsFilter) {
  if (f.storeIds.length === 0) return false;
  const p = f.period.current;
  const [stores, tx] = await Promise.all([
    db.store.count({ where: { id: { in: f.storeIds }, isDemo: true } }),
    db.transaction.count({ where: { storeId: { in: f.storeIds }, isDemo: true, date: { gte: dt(p.from), lte: dt(p.to) } } }),
  ]);
  return stores + tx > 0;
}

const BUILDERS: Record<ReportKind, (c: Ctx) => Promise<Built>> = {
  // ── Executive summary: KPI scorecard + rule-based insights
  async executive({ f, t, locale }) {
    const p = f.period;
    const [s, cats, catsLy] = await Promise.all([snapshot(f), byCategory(f.storeIds, p.current), byCategory(f.storeIds, p.lastYear)]);
    const kpiRows: [keyof Kpis, string, Row["kind"]][] = [
      ["net", t("kpi.netSales"), "money"],
      ["invoices", t("kpi.invoices"), "int"],
      ["units", t("kpi.units"), "int"],
      ["traffic", t("kpi.traffic"), "int"],
      ["scr", "SCR", "pct"],
      ["upt", "UPT", "dec2"],
      ["atv", "ATV", "money"],
      ["aur", "AUR", "money"],
      ["ept", "EPT", "money"],
      ["discountRate", t("kpi.discountRate"), "pct"],
      ["trafficCoverage", t("rep.coverage"), "pct"],
    ];
    const cols: Column[] = [
      { key: "kpi", label: "KPI", kind: "text" },
      { key: "cur", label: t("kpi.thisPeriod"), kind: "row" },
      { key: "prev", label: t("kpi.previous"), kind: "row" },
      { key: "ly", label: t("kpi.lastYear"), kind: "row" },
      { key: "vsPrev", label: t("kpi.vsPrev"), kind: "delta" },
      { key: "vsLy", label: t("kpi.vsLy"), kind: "delta" },
    ];
    const rows: Row[] = kpiRows.map(([k, label, kind]) => ({
      kind,
      strong: k === "net",
      cells: { kpi: label, cur: s.cur[k], prev: s.prev[k], ly: s.ly[k], vsPrev: growth(s.cur[k], s.prev[k]), vsLy: growth(s.cur[k], s.ly[k]) },
    }));
    rows.push({ kind: "money", cells: { kpi: f.proration === "DAILY" ? t("kpi.targetProrated") : t("kpi.target"), cur: s.target, prev: "", ly: "", vsPrev: "", vsLy: "" } });
    rows.push({ kind: "pct", strong: true, cells: { kpi: t("kpi.achievement"), cur: s.achievement, prev: "", ly: "", vsPrev: "", vsLy: "" } });
    rows.push({ kind: "pct", cells: { kpi: t("kpi.lflGrowth"), cur: s.lfl.growth, prev: "", ly: "", vsPrev: "", vsLy: "" } });

    const lyCat = new Map(catsLy.map((c) => [c.categoryId, c]));
    const catNames = new Map([...cats, ...catsLy].map((c) => [c.categoryId, c.name]));
    const insights = deriveInsights({
      cur: s.cur,
      ly: s.ly,
      achievement: s.achievement,
      lfl: s.lfl,
      stores: s.lfl.stores.map((x) => ({ name: x.name, net: x.cur, ly: x.ly })),
      categories: [...catNames].map(([id, name]) => ({ name, net: cats.find((c) => c.categoryId === id)?.net ?? 0, ly: lyCat.get(id)?.net ?? 0 })),
      th: {
        declinePct: Number(f.settings["notify.declinePct"]),
        scrMinPct: Number(f.settings["notify.scrMinPct"]),
        paceWarnPct: Number(f.settings["notify.paceWarnPct"]),
        coverageMinPct: 90,
      },
    });
    return {
      sections: [{ id: "scorecard", title: t("kpi.scorecard"), columns: cols, rows }],
      insights,
      notes: [
        t("kpi.periodsNote", { prev: fmtRange(locale, p.previous.from, p.previous.to), ly: fmtRange(locale, p.lastYear.from, p.lastYear.to) }),
        t("kpi.ratioNote"),
        t("rep.insightNote"),
      ],
    };
  },

  // ── Store comparison: same KPIs per store, ranked by net sales
  async stores({ f, t }) {
    const s = await snapshot(f);
    const tg = await salesTargets(f.storeIds, f.period.current, f.proration);
    const lfl = new Map(s.lfl.stores.map((x) => [x.storeId, x]));
    const rows: Row[] = f.stores
      .filter((st) => f.storeIds.includes(st.id))
      .map((st) => {
        const tot = s.byStore.get(st.id);
        const k = tot ? computeKpis(tot, f.conventions) : null;
        const target = tg.byKey.get(st.id) ?? null;
        const l = lfl.get(st.id);
        return {
          cells: {
            store: st.name,
            code: st.code,
            net: k?.net ?? 0,
            target,
            ach: achievement(k?.net ?? null, target),
            invoices: k?.invoices ?? 0,
            traffic: k?.traffic ?? null,
            scr: k?.scr ?? null,
            upt: k?.upt ?? null,
            atv: k?.atv ?? null,
            ly: l?.ly ?? 0,
            vsLy: growth(k?.net ?? 0, l?.ly ?? 0),
            lfl: l ? (l.eligible ? t("common.yes") : `${t("common.no")}: ${labelOr(t, `lfl.reason.${l.reason}`, String(l.reason))}`) : "",
          },
        };
      })
      .sort((a, b) => Number(b.cells.net) - Number(a.cells.net))
      .map((r, i) => ({ ...r, cells: { rank: i + 1, ...r.cells } }));
    const c = s.cur;
    return {
      sections: [
        {
          id: "stores",
          title: t("kpi.storeComparison"),
          columns: [
            { key: "rank", label: "#", kind: "int" },
            { key: "store", label: t("sales.store"), kind: "text" },
            { key: "code", label: t("common.code"), kind: "text" },
            { key: "net", label: t("kpi.netSales"), kind: "money" },
            { key: "target", label: t("kpi.target"), kind: "money" },
            { key: "ach", label: t("kpi.achievement"), kind: "pct" },
            { key: "invoices", label: t("kpi.invoices"), kind: "int" },
            { key: "traffic", label: t("kpi.traffic"), kind: "int" },
            { key: "scr", label: "SCR", kind: "pct" },
            { key: "upt", label: "UPT", kind: "dec2" },
            { key: "atv", label: "ATV", kind: "money" },
            { key: "ly", label: t("rep.netLy"), kind: "money" },
            { key: "vsLy", label: t("kpi.vsLy"), kind: "delta" },
            { key: "lfl", label: t("lfl.comparable"), kind: "text" },
          ],
          rows,
          total: {
            strong: true,
            cells: { rank: "", store: t("common.total"), code: "", net: c.net, target: s.target, ach: s.achievement, invoices: c.invoices, traffic: c.traffic, scr: c.scr, upt: c.upt, atv: c.atv, ly: s.ly.net, vsLy: growth(c.net, s.ly.net), lfl: "" },
          },
        },
      ],
      notes: [t("rep.targetNote"), t("kpi.ratioNote")],
    };
  },

  // ── Sales by day / week / month, aligned with the same dates last year
  async sales({ f, t, locale }) {
    const p = f.period;
    const grain = grainFor(p.current);
    const ws = f.settings["business.weekStart"];
    const [cur, ly] = await Promise.all([salesSeries(f.storeIds, p.current, grain, ws), salesSeries(f.storeIds, p.lastYear, grain, ws)]);
    const curMap = new Map(cur.map((x) => [x.bucket, x]));
    const lyMap = new Map(ly.map((x) => [x.bucket, x.net]));
    const fmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", grain === "month" ? { month: "long", year: "numeric", timeZone: "UTC" } : { weekday: grain === "day" ? "short" : undefined, day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const rows: Row[] = bucketsFor(p.current, grain, ws).map((b) => {
      const x = curMap.get(b);
      const lyNet = lyMap.get(lastYearBucket(b, grain)) ?? 0;
      return {
        cells: {
          period: grain === "week" ? t("rep.weekOf", { date: fmt.format(dt(b)) }) : fmt.format(dt(b)),
          net: x?.net ?? 0,
          invoices: x?.invoices ?? 0,
          units: x?.units ?? 0,
          atv: x && x.invoices > 0 ? x.net / x.invoices : null,
          ly: lyNet,
          vsLy: growth(x?.net ?? 0, lyNet),
        },
      };
    });
    // Totals come from the full series, so partial weeks at the edges are never dropped.
    const sum = (xs: { net: number; invoices: number; units: number }[]) => xs.reduce((a, x) => ({ net: a.net + x.net, invoices: a.invoices + x.invoices, units: a.units + x.units }), { net: 0, invoices: 0, units: 0 });
    const tot = { ...sum(cur), ly: sum(ly).net };
    return {
      sections: [
        {
          id: "sales",
          title: t(`rep.grain.${grain}` as never),
          columns: [
            { key: "period", label: t("kpi.period"), kind: "text" },
            { key: "net", label: t("kpi.netSales"), kind: "money" },
            { key: "invoices", label: t("kpi.invoices"), kind: "int" },
            { key: "units", label: t("kpi.units"), kind: "int" },
            { key: "atv", label: "ATV", kind: "money" },
            { key: "ly", label: t("rep.netLy"), kind: "money" },
            { key: "vsLy", label: t("kpi.vsLy"), kind: "delta" },
          ],
          rows,
          total: {
            strong: true,
            cells: { period: t("common.total"), net: tot.net, invoices: tot.invoices, units: tot.units, atv: tot.invoices > 0 ? tot.net / tot.invoices : null, ly: tot.ly, vsLy: growth(tot.net, tot.ly) },
          },
        },
      ],
      notes: [t("rep.salesNote")],
    };
  },

  // ── Category performance
  async categories({ f, t }) {
    const p = f.period;
    const [cur, ly, tg] = await Promise.all([byCategory(f.storeIds, p.current), byCategory(f.storeIds, p.lastYear), salesTargets(f.storeIds, p.current, f.proration, { scope: "CATEGORY" })]);
    const lyMap = new Map(ly.map((c) => [c.categoryId, c]));
    const all = new Map([...ly, ...cur].map((c) => [c.categoryId, c.name]));
    const totalNet = cur.reduce((a, c) => a + c.net, 0);
    const totalLy = ly.reduce((a, c) => a + c.net, 0);
    const rows: Row[] = [...all]
      .map(([id, name]) => {
        const c = cur.find((x) => x.categoryId === id);
        const l = lyMap.get(id);
        const target = tg.byKey.get(id) ?? null;
        return {
          cells: { category: name, net: c?.net ?? 0, share: share(c?.net ?? 0, totalNet), units: c?.units ?? 0, invoices: c?.invoices ?? 0, ly: l?.net ?? 0, vsLy: growth(c?.net ?? 0, l?.net ?? 0), target, ach: achievement(c?.net ?? 0, target) },
        };
      })
      .sort((a, b) => Number(b.cells.net) - Number(a.cells.net));
    return {
      sections: [
        {
          id: "categories",
          title: t("cat.performance"),
          columns: [
            { key: "category", label: t("product.category"), kind: "text" },
            { key: "net", label: t("kpi.netSales"), kind: "money" },
            { key: "share", label: t("cat.share"), kind: "pct" },
            { key: "units", label: t("kpi.units"), kind: "int" },
            { key: "invoices", label: t("kpi.invoices"), kind: "int" },
            { key: "ly", label: t("rep.netLy"), kind: "money" },
            { key: "vsLy", label: t("kpi.vsLy"), kind: "delta" },
            { key: "target", label: t("kpi.target"), kind: "money" },
            { key: "ach", label: t("kpi.achievement"), kind: "pct" },
          ],
          rows,
          total: { strong: true, cells: { category: t("common.total"), net: totalNet, share: totalNet > 0 ? 100 : null, units: cur.reduce((a, c) => a + c.units, 0), invoices: "", ly: totalLy, vsLy: growth(totalNet, totalLy), target: tg.total, ach: achievement(totalNet, tg.total) } },
        },
      ],
      notes: [t("cat.snapshotNote"), t("rep.categoryInvoicesNote")],
    };
  },

  // ── Product sales (every product sold in the period)
  async products({ f, t }) {
    const rows = (await byProduct(f.storeIds, f.period.current)).sort((a, b) => b.net - a.net);
    const total = rows.reduce((a, r) => a + r.net, 0);
    return {
      sections: [
        {
          id: "products",
          title: t("prod.skuPerformance"),
          columns: [
            { key: "rank", label: "#", kind: "int" },
            { key: "sku", label: t("product.sku"), kind: "text" },
            { key: "name", label: t("product.name"), kind: "text" },
            { key: "category", label: t("product.category"), kind: "text" },
            { key: "units", label: t("kpi.units"), kind: "int" },
            { key: "net", label: t("kpi.netSales"), kind: "money" },
            { key: "share", label: t("cat.share"), kind: "pct" },
            { key: "invoices", label: t("kpi.invoices"), kind: "int" },
          ],
          rows: rows.map((r, i) => ({ cells: { rank: i + 1, sku: r.sku, name: r.name, category: r.category, units: r.units, net: r.net, share: share(r.net, total), invoices: r.invoices } })),
          total: { strong: true, cells: { rank: "", sku: "", name: t("common.total"), category: "", units: rows.reduce((a, r) => a + r.units, 0), net: total, share: total > 0 ? 100 : null, invoices: "" } },
        },
      ],
      notes: [t("rep.productNote")],
    };
  },

  // ── Individual staff results (attributed to the invoice's salesperson)
  async staff({ f, t }) {
    const [rows, tg] = await Promise.all([byStaff(f.storeIds, f.period.current), salesTargets(f.storeIds, f.period.current, f.proration, { scope: "STAFF" })]);
    rows.sort((a, b) => b.net - a.net);
    const total = rows.reduce((a, r) => a + r.net, 0);
    const totInv = rows.reduce((a, r) => a + r.invoices, 0);
    const totUnits = rows.reduce((a, r) => a + r.units, 0);
    return {
      sections: [
        {
          id: "staff",
          title: t("kpi.staffSummary"),
          columns: [
            { key: "rank", label: "#", kind: "int" },
            { key: "name", label: t("staff.fullName"), kind: "text" },
            { key: "status", label: t("common.status"), kind: "text" },
            { key: "net", label: t("kpi.netSales"), kind: "money" },
            { key: "share", label: t("cat.share"), kind: "pct" },
            { key: "invoices", label: t("kpi.invoices"), kind: "int" },
            { key: "units", label: t("kpi.units"), kind: "int" },
            { key: "atv", label: "ATV", kind: "money" },
            { key: "upt", label: "UPT", kind: "dec2" },
            { key: "target", label: t("kpi.target"), kind: "money" },
            { key: "ach", label: t("kpi.achievement"), kind: "pct" },
          ],
          rows: rows.map((r, i) => {
            const target = tg.byKey.get(r.staffId) ?? null;
            return {
              cells: {
                rank: i + 1,
                name: r.name,
                status: r.isActive ? t("common.active") : t("common.inactive"),
                net: r.net,
                share: share(r.net, total),
                invoices: r.invoices,
                units: r.units,
                atv: r.invoices > 0 ? r.net / r.invoices : null,
                upt: r.invoices > 0 ? r.units / r.invoices : null,
                target,
                ach: achievement(r.net, target),
              },
            };
          }),
          total: { strong: true, cells: { rank: "", name: t("common.total"), status: "", net: total, share: total > 0 ? 100 : null, invoices: totInv, units: totUnits, atv: totInv > 0 ? total / totInv : null, upt: totInv > 0 ? totUnits / totInv : null, target: tg.total, ach: achievement(total, tg.total) } },
        },
      ],
      notes: [t("rep.staffNote")],
    };
  },

  // ── Customer mix by country and by customer type
  async customers({ f, t, locale }) {
    const [byCountry, byType] = await Promise.all([byCustomer(f.storeIds, f.period.current, "country"), byCustomer(f.storeIds, f.period.current, "type")]);
    const mk = (id: string, title: string, label: string, list: typeof byCountry, name: (k: string | null) => string): Section => {
      const total = list.reduce((a, r) => a + r.net, 0);
      const inv = list.reduce((a, r) => a + r.invoices, 0);
      return {
        id,
        title,
        columns: [
          { key: "key", label, kind: "text" },
          { key: "invoices", label: t("kpi.invoices"), kind: "int" },
          { key: "invShare", label: t("rep.invoiceShare"), kind: "pct" },
          { key: "net", label: t("kpi.netSales"), kind: "money" },
          { key: "share", label: t("cat.share"), kind: "pct" },
          { key: "atv", label: "ATV", kind: "money" },
        ],
        rows: [...list]
          .sort((a, b) => b.net - a.net)
          .map((r) => ({ cells: { key: name(r.key), invoices: r.invoices, invShare: share(r.invoices, inv), net: r.net, share: share(r.net, total), atv: r.invoices > 0 ? r.net / r.invoices : null } })),
        total: { strong: true, cells: { key: t("common.total"), invoices: inv, invShare: inv > 0 ? 100 : null, net: total, share: total > 0 ? 100 : null, atv: inv > 0 ? total / inv : null } },
      };
    };
    const unknown = t("rep.unknown");
    return {
      sections: [
        mk("country", t("rep.byCountry"), t("sales.country"), byCountry, (k) => (k ? countryName(k, locale) : unknown)),
        mk("type", t("rep.byType"), t("sales.customerType"), byType, (k) => (k ? labelOr(t, `cust.${k}`, k) : unknown)),
      ],
      notes: [t("rep.customerNote")],
    };
  },

  // ── Stock position today (ledger-based), per store; product detail for one store
  async inventory({ f, t }) {
    const s = f.settings;
    const today = f.today;
    const window = Number(s["inventory.salesWindowDays"]);
    const from = addDays(today, -(window - 1));
    const th = { slowCoverDays: Number(s["inventory.slowCoverDays"]), fastCoverDays: Number(s["inventory.fastCoverDays"]) };
    const products = await db.product.findMany({ where: { status: "ACTIVE" }, include: { category: { select: { name: true } } }, orderBy: [{ category: { sortOrder: "asc" } }, { sku: "asc" }] });
    const stores = f.stores.filter((x) => f.storeIds.includes(x.id));
    const summary: Row[] = [];
    let detail: Row[] = [];
    for (const st of stores) {
      const [onHand, sold, policies] = await Promise.all([stockOnHand(st.id), unitsSold(st.id, from, today), db.stockPolicy.findMany({ where: { storeId: st.id } })]);
      const pol = new Map(policies.map((p) => [p.productId, p]));
      const rows = products.map((p) => {
        const oh = onHand.get(p.id);
        const pl = pol.get(p.id);
        const c = classifyStock({ hasMovements: !!oh, onHand: oh?.onHand ?? 0, minStock: pl?.minStock ?? null, soldInWindow: sold.get(p.id) ?? 0, windowDays: window }, th);
        return { p, oh, pl, sold: sold.get(p.id) ?? 0, ...c, reorder: pl && oh ? suggestedReorder(oh.onHand, pl.minStock, pl.reorderQty) : 0 };
      });
      const tracked = rows.filter((r) => r.oh);
      const n = (c: string) => rows.filter((r) => r.cls === c).length;
      summary.push({
        cells: { store: st.name, tracked: tracked.length, onHand: tracked.reduce((a, r) => a + (r.oh?.onHand ?? 0), 0), sold: tracked.reduce((a, r) => a + r.sold, 0), out: n("OUT"), low: n("LOW"), slow: n("SLOW"), fast: n("FAST"), noData: n("NO_DATA") },
      });
      if (f.storeId) {
        detail = rows
          .filter((r) => r.oh)
          .map((r) => ({
            cells: {
              sku: r.p.sku,
              name: r.p.name,
              category: r.p.category.name,
              onHand: r.oh?.onHand ?? 0,
              min: r.pl?.minStock ?? null,
              sold: r.sold,
              cover: r.coverDays,
              cls: t(`cls.${r.cls}` as never),
              reorder: r.reorder,
            },
          }));
      }
    }
    const sections: Section[] = [
      {
        id: "summary",
        title: t("rep.stockSummary"),
        columns: [
          { key: "store", label: t("sales.store"), kind: "text" },
          { key: "tracked", label: t("rep.trackedSku"), kind: "int" },
          { key: "onHand", label: t("inv.onHand"), kind: "int" },
          { key: "sold", label: t("inv.soldWindow", { n: window }), kind: "int" },
          { key: "out", label: t("cls.OUT"), kind: "int" },
          { key: "low", label: t("cls.LOW"), kind: "int" },
          { key: "slow", label: t("cls.SLOW"), kind: "int" },
          { key: "fast", label: t("cls.FAST"), kind: "int" },
          { key: "noData", label: t("cls.NO_DATA"), kind: "int" },
        ],
        rows: summary,
      },
    ];
    if (f.storeId)
      sections.push({
        id: "detail",
        title: t("rep.stockDetail"),
        columns: [
          { key: "sku", label: t("product.sku"), kind: "text" },
          { key: "name", label: t("product.name"), kind: "text" },
          { key: "category", label: t("product.category"), kind: "text" },
          { key: "onHand", label: t("inv.onHand"), kind: "int" },
          { key: "min", label: t("inv.minStock"), kind: "int" },
          { key: "sold", label: t("inv.soldWindow", { n: window }), kind: "int" },
          { key: "cover", label: t("rep.coverDays"), kind: "dec1" },
          { key: "cls", label: t("common.status"), kind: "text" },
          { key: "reorder", label: t("inv.reorder"), kind: "int" },
        ],
        rows: detail,
      });
    return {
      sections,
      notes: [t("rep.stockAsOf", { date: today, n: window }), ...(f.storeId ? [] : [t("rep.stockPickStore")])],
    };
  },

  // ── Attendance recap for the period, per staff and store
  async attendance({ f, t }) {
    const p = f.period.current;
    const rec = await db.attendanceRecord.findMany({
      where: { storeId: { in: f.storeIds }, date: { gte: dt(p.from), lte: dt(p.to) } },
      select: { staffId: true, storeId: true, status: true, lateMinutes: true, staff: { select: { fullName: true } }, store: { select: { name: true } } },
    });
    const m = new Map<string, Row["cells"]>();
    for (const r of rec) {
      const k = `${r.staffId}|${r.storeId}`;
      const row = m.get(k) ?? { name: r.staff.fullName, store: r.store.name, recorded: 0, PRESENT: 0, LATE: 0, lateMin: 0, ABSENT: 0, LEAVE: 0, SICK: 0, OFF: 0 };
      row.recorded = Number(row.recorded) + 1;
      row[r.status] = Number(row[r.status]) + 1;
      row.lateMin = Number(row.lateMin) + r.lateMinutes;
      m.set(k, row);
    }
    const rows = [...m.values()].sort((a, b) => Number(b.LATE) + Number(b.ABSENT) - (Number(a.LATE) + Number(a.ABSENT)) || String(a.name).localeCompare(String(b.name)));
    const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
    return {
      sections: [
        {
          id: "attendance",
          title: t("rep.attendanceRecap"),
          columns: [
            { key: "name", label: t("staff.fullName"), kind: "text" },
            { key: "store", label: t("sales.store"), kind: "text" },
            { key: "recorded", label: t("rep.daysRecorded"), kind: "int" },
            { key: "PRESENT", label: t("att.PRESENT"), kind: "int" },
            { key: "LATE", label: t("att.LATE"), kind: "int" },
            { key: "lateMin", label: t("att.lateMinutes"), kind: "int" },
            { key: "ABSENT", label: t("att.ABSENT"), kind: "int" },
            { key: "LEAVE", label: t("att.LEAVE"), kind: "int" },
            { key: "SICK", label: t("att.SICK"), kind: "int" },
            { key: "OFF", label: t("att.OFF"), kind: "int" },
          ],
          rows: rows.map((cells) => ({ cells })),
          total: {
            strong: true,
            cells: { name: t("common.total"), store: "", recorded: sum("recorded"), PRESENT: sum("PRESENT"), LATE: sum("LATE"), lateMin: sum("lateMin"), ABSENT: sum("ABSENT"), LEAVE: sum("LEAVE"), SICK: sum("SICK"), OFF: sum("OFF") },
          },
        },
      ],
      notes: [t("rep.attendanceNote")],
    };
  },

  // ── People development: overview of the team, or one person's full profile (?staff=)
  async people({ f, t, locale, sp }) {
    const p = f.period.current;
    const dt0 = dt(p.from);
    const dt1 = dt(p.to);
    const staffId = typeof sp?.staff === "string" ? sp.staff : null;
    if (staffId) {
      const s = await db.staff.findFirst({
        where: { AND: [{ id: staffId }, await staffWhere()] },
        include: {
          assignments: { where: { endDate: null }, include: { store: true } },
          assessments: { orderBy: { date: "desc" }, include: { scores: { include: { criterion: true } } } },
          developmentGoals: { orderBy: [{ status: "asc" }, { targetDate: "asc" }] },
          trainingRecords: { orderBy: { date: "desc" } },
          coachingRecords: { orderBy: { date: "desc" } },
          careerEvents: { orderBy: { date: "desc" } },
        },
      });
      if (!s) return { sections: [], notes: [t("common.forbidden")] };
      const latest = new Map<string, { name: string; area: string; score: number; date: Date }>();
      for (const a of s.assessments) for (const x of a.scores) if (!latest.has(x.criterionId)) latest.set(x.criterionId, { name: x.criterion.name, area: x.criterion.area, score: x.score, date: a.date });
      const D = (v: Date | null | undefined) => (v ? fmtDate(locale, v) : "");
      const sections: Section[] = [
          {
            id: "profile",
            title: t("people.profile"),
            columns: [
              { key: "k", label: t("rep.field"), kind: "text" },
              { key: "v", label: t("rep.value"), kind: "text" },
            ],
            rows: [
              [t("staff.fullName"), s.fullName],
              [t("staff.code"), s.employeeCode],
              [t("staff.position"), s.position ?? ""],
              [t("sales.store"), s.assignments.map((a) => a.store.name).join(", ")],
              [t("rep.latestAverage"), s.assessments[0]?.average ? new Intl.NumberFormat(locale === "en" ? "en-GB" : "id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(s.assessments[0].average)) : t("common.na")],
            ].map(([k, v]) => ({ cells: { k, v } })),
          },
          {
            id: "scores",
            title: t("people.competency"),
            columns: [
              { key: "area", label: t("people.area"), kind: "text" },
              { key: "name", label: t("people.criteria"), kind: "text" },
              { key: "score", label: t("rep.score"), kind: "int" },
              { key: "date", label: t("people.date"), kind: "text" },
            ],
            rows: [...latest.values()].map((x) => ({ cells: { area: labelOr(t, `area.${x.area}`, x.area), name: x.name, score: x.score, date: D(x.date) } })),
          },
          {
            id: "assessments",
            title: t("people.history"),
            columns: [
              { key: "date", label: t("people.date"), kind: "text" },
              { key: "type", label: t("people.type"), kind: "text" },
              { key: "avg", label: t("rep.average"), kind: "dec2" },
              { key: "rating", label: t("rep.rating"), kind: "text" },
              { key: "gaps", label: t("rep.gaps"), kind: "text" },
            ],
            rows: s.assessments.map((a) => ({ cells: { date: D(a.date), type: labelOr(t, `people.type${a.type}`, a.type), avg: a.average ? Number(a.average) : null, rating: a.rating ? labelOr(t, `people.rating${a.rating}`, a.rating) : "", gaps: a.gaps ?? "" } })),
          },
          {
            id: "goals",
            title: t("people.idp"),
            columns: [
              { key: "title", label: t("rep.goal"), kind: "text" },
              { key: "area", label: t("people.area"), kind: "text" },
              { key: "action", label: t("rep.action"), kind: "text" },
              { key: "due", label: t("rep.due"), kind: "text" },
              { key: "status", label: t("common.status"), kind: "text" },
            ],
            rows: s.developmentGoals.map((g) => ({ cells: { title: g.title, area: g.area ? labelOr(t, `area.${g.area}`, g.area) : "", action: g.action ?? "", due: D(g.targetDate), status: labelOr(t, `goal.${g.status}`, g.status) } })),
          },
          {
            id: "training",
            title: t("people.training"),
            columns: [
              { key: "date", label: t("people.date"), kind: "text" },
              { key: "title", label: t("rep.training"), kind: "text" },
              { key: "provider", label: t("rep.provider"), kind: "text" },
              { key: "hours", label: t("rep.hours"), kind: "dec1" },
              { key: "status", label: t("common.status"), kind: "text" },
            ],
            rows: s.trainingRecords.map((x) => ({ cells: { date: D(x.date), title: x.title, provider: x.provider ?? "", hours: x.hours ? Number(x.hours) : null, status: labelOr(t, `training.${x.status}`, x.status) } })),
          },
          {
            id: "coaching",
            title: t("people.coaching"),
            columns: [
              { key: "date", label: t("people.date"), kind: "text" },
              { key: "topic", label: t("rep.topic"), kind: "text" },
              { key: "follow", label: t("rep.followUp"), kind: "text" },
              { key: "due", label: t("rep.due"), kind: "text" },
            ],
            rows: s.coachingRecords.map((x) => ({ cells: { date: D(x.date), topic: x.topic, follow: x.followUp ?? "", due: D(x.followUpDate) } })),
          },
          {
            id: "career",
            title: t("people.career"),
            columns: [
              { key: "date", label: t("people.date"), kind: "text" },
              { key: "type", label: t("common.status"), kind: "text" },
              { key: "change", label: t("rep.change"), kind: "text" },
            ],
            rows: s.careerEvents.map((x) => ({ cells: { date: D(x.date), type: labelOr(t, `career.${x.type}`, x.type), change: `${x.fromValue ?? "—"} → ${x.toValue ?? "—"}` } })),
          },
      ];
      for (const sec of sections) if (sec.rows.length === 0) sec.note = t("common.empty");
      return { title: `${t("rep.k.people")}: ${s.fullName}`, sections, notes: [t("rep.peopleProfileNote")] };
    }
    const assigned = await db.staffStoreAssignment.findMany({
      where: { storeId: { in: f.storeIds }, endDate: null },
      include: {
        store: { select: { name: true } },
        staff: {
          select: {
            id: true,
            fullName: true,
            position: true,
            assessments: { orderBy: { date: "desc" }, take: 1, select: { date: true, average: true } },
            developmentGoals: { where: { status: { in: ["OPEN", "IN_PROGRESS"] } }, select: { id: true } },
            trainingRecords: { where: { date: { gte: dt0, lte: dt1 } }, select: { status: true, hours: true } },
            coachingRecords: { where: { date: { gte: dt0, lte: dt1 } }, select: { id: true } },
          },
        },
      },
      orderBy: { staff: { fullName: "asc" } },
    });
    return {
      sections: [
        {
          id: "team",
          title: t("rep.peopleTeam"),
          columns: [
            { key: "name", label: t("staff.fullName"), kind: "text" },
            { key: "store", label: t("sales.store"), kind: "text" },
            { key: "position", label: t("staff.position"), kind: "text" },
            { key: "lastDate", label: t("rep.lastAssessment"), kind: "text" },
            { key: "avg", label: t("rep.latestAverage"), kind: "dec2" },
            { key: "goals", label: t("rep.openGoals"), kind: "int" },
            { key: "training", label: t("rep.trainingsDone"), kind: "int" },
            { key: "hours", label: t("rep.hours"), kind: "dec1" },
            { key: "coaching", label: t("rep.coachingSessions"), kind: "int" },
          ],
          rows: assigned.map((a) => {
            const s = a.staff;
            const done = s.trainingRecords.filter((x) => x.status === "COMPLETED");
            return {
              cells: {
                name: s.fullName,
                store: a.store.name,
                position: s.position ?? "",
                lastDate: s.assessments[0] ? fmtDate(locale, s.assessments[0].date) : "",
                avg: s.assessments[0]?.average ? Number(s.assessments[0].average) : null,
                goals: s.developmentGoals.length,
                training: done.length,
                hours: done.reduce((x, r) => x + (r.hours ? Number(r.hours) : 0), 0),
                coaching: s.coachingRecords.length,
              },
            };
          }),
        },
      ],
      notes: [t("rep.peopleNote")],
    };
  },

  // ── Discipline cases in the period
  async discipline({ f, t, locale }) {
    const p = f.period.current;
    const cases = await db.disciplineRecord.findMany({
      where: { storeId: { in: f.storeIds }, date: { gte: dt(p.from), lte: dt(p.to) } },
      include: { staff: { select: { fullName: true } }, store: { select: { name: true } } },
      orderBy: { date: "desc" },
    });
    return {
      sections: [
        {
          id: "cases",
          title: t("rep.k.discipline"),
          columns: [
            { key: "date", label: t("sales.date"), kind: "text" },
            { key: "name", label: t("staff.fullName"), kind: "text" },
            { key: "store", label: t("sales.store"), kind: "text" },
            { key: "category", label: t("product.category"), kind: "text" },
            { key: "stage", label: t("common.status"), kind: "text" },
            { key: "action", label: t("rep.formalAction"), kind: "text" },
            { key: "due", label: t("rep.due"), kind: "text" },
            { key: "desc", label: t("common.description"), kind: "text" },
          ],
          rows: cases.map((c) => ({
            cells: {
              date: fmtDate(locale, c.date),
              name: c.staff.fullName,
              store: c.store.name,
              category: labelOr(t, `dcat.${c.category}`, c.category),
              stage: labelOr(t, `stage.${c.stage}`, c.stage),
              action: c.formalAction ? labelOr(t, `formal.${c.formalAction}`, c.formalAction) : "",
              due: c.followUpDue ? fmtDate(locale, c.followUpDue) : "",
              desc: c.description.length > 140 ? `${c.description.slice(0, 140)}…` : c.description,
            },
          })),
        },
      ],
      notes: [t("rep.disciplineNote")],
    };
  },
};
