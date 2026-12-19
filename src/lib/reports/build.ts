import "server-only";
import { db } from "@/lib/db";
import { byCategory, byProduct, salesSeries, salesTargets } from "@/lib/kpi/engine";
import { snapshot, grainFor } from "@/lib/kpi/report";
import { achievement, computeKpis, growth, type Kpis } from "@/lib/kpi/formulas";
import { bucketsFor, lastYearBucket } from "@/lib/kpi/periods";
import { fmtRange } from "@/lib/kpi/format";
import type { AnalyticsFilter } from "@/lib/kpi/filter";
import { labelOr, type Locale, type T } from "@/lib/i18n";
import { deriveInsights } from "./insights";
import type { Column, Report, ReportKind, Row, Section } from "./types";

type Ctx = { f: AnalyticsFilter; t: T; locale: Locale; userName: string; sp?: Record<string, string | string[] | undefined> };
type Built = { sections: Section[]; insights?: Report["insights"]; notes?: string[]; title?: string };

const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);
const dt = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Build one report from saved data, for the stores and period in the filter (already authorised). */
export async function buildReport(kind: ReportKind, ctx: Ctx): Promise<Report> {
  const { f, t, locale } = ctx;
  const p = f.period.current;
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
};
