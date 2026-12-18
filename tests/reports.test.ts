import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { computeKpis, EMPTY_TOTALS, type Totals } from "@/lib/kpi/formulas";
import { deriveInsights, type InsightInput } from "@/lib/reports/insights";
import { describeInsight } from "@/lib/reports/describe";
import { cellKind, formatCell } from "@/lib/reports/format";
import { translator } from "@/lib/i18n";
import type { Report } from "@/lib/reports/types";

// The renderers import "server-only", which throws outside React Server Components.
vi.mock("server-only", () => ({}));

const conv = { ept: "NET_SALES_PER_TRAFFIC", aur: "NET_SALES_PER_UNIT" } as const;
const k = (x: Partial<Totals>) => computeKpis({ ...EMPTY_TOTALS, storeDays: 30, ...x }, conv);
const cur = k({ net: 1100, gross: 1200, discount: 100, invoices: 110, units: 220, traffic: 1000, invoicesOnTrafficDays: 110, netOnTrafficDays: 1100, trafficDays: 30 });
const ly = k({ net: 1000, gross: 1050, discount: 50, invoices: 100, units: 190, traffic: 1000, invoicesOnTrafficDays: 100, netOnTrafficDays: 1000, trafficDays: 30 });
const base: InsightInput = {
  cur,
  ly,
  achievement: 104,
  lfl: { growth: 8, comparable: 2, cur: 900, ly: 833 },
  stores: [
    { name: "A", net: 600, ly: 500 },
    { name: "B", net: 500, ly: 500 },
  ],
  categories: [
    { name: "TRAVEL", net: 700, ly: 600 },
    { name: "LADIES", net: 400, ly: 400 },
  ],
  th: { declinePct: 10, scrMinPct: 5, paceWarnPct: 90, coverageMinPct: 90 },
};
const kinds = (x: Partial<InsightInput>) => deriveInsights({ ...base, ...x }).map((i) => i.kind);

describe("deriveInsights", () => {
  it("reports growth, target, LFL, best/worst store and the category that moved", () => {
    const k = kinds({});
    expect(k).toEqual(expect.arrayContaining(["salesUp", "drivers", "targetAchieved", "lflUp", "bestStore", "worstStore", "categoryGain", "scrChange", "discountUp"]));
    expect(k).not.toContain("categoryLoss"); // LADIES didn't change
  });

  it("splits sales growth exactly into invoices × ATV", () => {
    const d = deriveInsights(base).find((i) => i.kind === "drivers")!;
    const g = (1 + d.values.invoices! / 100) * (1 + d.values.atv! / 100) - 1;
    expect(g * 100).toBeCloseTo(10, 6); // 1100 vs 1000
  });

  it("puts critical findings first and grades the decline by the threshold", () => {
    const down = k({ net: 850, invoices: 100, units: 190, gross: 900 });
    const i = deriveInsights({ ...base, cur: down, achievement: 60 });
    expect(i[0].severity).toBe("critical");
    expect(i.find((x) => x.kind === "salesDown")?.severity).toBe("critical"); // −15% ≤ −10%
    expect(i.find((x) => x.kind === "targetBehind")?.severity).toBe("critical"); // 60 < 90 − 15
  });

  it("never invents a comparison when there is no base", () => {
    const empty = k({});
    const k2 = kinds({ ly: empty, achievement: null, lfl: { growth: null, comparable: 0, cur: 0, ly: 0 }, stores: [{ name: "A", net: 5, ly: 0 }], categories: [] });
    expect(k2).toEqual(expect.arrayContaining(["noLyBase", "noTarget"]));
    expect(k2).not.toEqual(expect.arrayContaining(["salesUp"]));
    expect(k2).not.toContain("drivers");
    expect(k2).not.toContain("bestStore");
    expect(k2).not.toContain("lflUp");
  });

  it("flags low conversion and incomplete traffic data", () => {
    const low = k({ net: 1100, invoices: 30, units: 60, traffic: 1000, invoicesOnTrafficDays: 30, netOnTrafficDays: 1100, trafficDays: 20 });
    expect(kinds({ cur: low })).toEqual(expect.arrayContaining(["scrLow", "trafficCoverage"]));
  });

  it("describes insights with formatted numbers in both languages", () => {
    const i = deriveInsights(base).find((x) => x.kind === "salesUp")!;
    expect(describeInsight(i, translator("id"), "id")).toMatch(/naik \+10,0%/);
    expect(describeInsight(i, translator("en"), "en")).toMatch(/up \+10\.0%/);
    for (const x of deriveInsights(base)) expect(describeInsight(x, translator("en"), "en")).not.toMatch(/\{\w+\}/);
  });
});

describe("report cell formatting", () => {
  it("shows N/A for missing numbers and signs changes", () => {
    expect(formatCell("en", "money", null, "N/A")).toBe("N/A");
    expect(formatCell("en", "text", null, "N/A")).toBe("");
    expect(formatCell("en", "delta", 3.25, "N/A")).toBe("+3.3%");
    expect(formatCell("en", "delta", -2, "N/A")).toBe("-2.0%");
    expect(formatCell("en", "dec2", 1.5, "N/A")).toBe("1.50");
  });
  it("uses the row's kind for mixed scorecard columns", () => {
    expect(cellKind({ key: "cur", label: "", kind: "row" }, { cells: {}, kind: "pct" })).toBe("pct");
    expect(cellKind({ key: "x", label: "", kind: "money" }, { cells: {}, kind: "pct" })).toBe("money");
  });
});

const sample: Report = {
  kind: "stores",
  title: "Perbandingan Toko",
  scope: "Semua toko (2)",
  period: "1–18 Des 2026",
  periodFrom: "2026-12-01",
  periodTo: "2026-12-18",
  generatedAt: "18 Des 2026 10.00",
  generatedBy: "Admin",
  demo: true,
  sections: [
    {
      id: "s",
      title: "Toko",
      columns: [
        { key: "store", label: "Toko", kind: "text" },
        { key: "net", label: "Penjualan", kind: "money" },
        { key: "ach", label: "Pencapaian", kind: "pct" },
        { key: "vs", label: "vs LY", kind: "delta" },
      ],
      rows: [
        { cells: { store: "Alpha", net: 1500000, ach: 104.5, vs: -2.5 } },
        { cells: { store: "Beta", net: 0, ach: null, vs: null } },
      ],
      total: { cells: { store: "Total", net: 1500000, ach: 104.5, vs: null } },
    },
  ],
  insights: [],
  notes: ["Catatan"],
};
const labels = { scope: "Cakupan", period: "Periode", generated: "Dibuat", by: "Oleh", demo: "DEMO", insights: "Insight", notes: "Catatan", severity: "Tingkat", page: "Halaman {n} dari {total}" };

describe("exports", () => {
  it("writes real numbers to Excel (percent as a fraction) and N/A for missing values", async () => {
    const { toXlsx } = await import("@/lib/reports/excel");
    const buf = await toXlsx(sample, { na: "N/A", labels, insights: [{ severity: "good", text: "ok" }] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Insight", "Toko", "Catatan"]);
    const ws = wb.getWorksheet("Toko")!;
    const values = ws.getSheetValues().filter(Boolean).map((r) => (r as unknown[]).slice(1));
    const alpha = values.find((r) => r[0] === "Alpha")!;
    expect(alpha).toEqual(["Alpha", 1500000, 1.045, -0.025]);
    expect(values.find((r) => r[0] === "Beta")).toEqual(["Beta", 0, "N/A", "N/A"]);
  });

  it("produces a PDF and keeps text inside the built-in font's character set", async () => {
    const { toPdf, pdfSafe } = await import("@/lib/reports/pdf");
    expect(pdfSafe("1–18 Des · Rp\u00a01.000 ≥ 5 → ok")).toBe("1-18 Des · Rp 1.000 >= 5 ? ok");
    const buf = toPdf(sample, { locale: "id", na: "N/A", labels, insights: [{ severity: "warning", severityLabel: "Perhatian", text: "Turun" }] });
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(2000);
  });
});

describe("report access", () => {
  it("follows each role's permissions", async () => {
    const { DEFAULT_ROLE_PERMISSIONS } = await import("@/lib/permissions");
    const { REPORT_KINDS, canUseReport } = await import("@/lib/reports/types");
    const open = (role: keyof typeof DEFAULT_ROLE_PERMISSIONS, a: "view" | "export") => REPORT_KINDS.filter((k) => canUseReport(new Set(DEFAULT_ROLE_PERMISSIONS[role]), k, a));
    expect(open("STAFF", "view")).toEqual([]);
    expect(open("SUPER_ADMIN", "export")).toEqual([...REPORT_KINDS]);
    expect(open("STORE_MANAGER", "export")).toEqual([...REPORT_KINDS]);
  });
  it("needs view on the source module, and export for downloads", async () => {
    const { canUseReport } = await import("@/lib/reports/types");
    const p = new Set(["reports:view", "kpi:view"]);
    expect(canUseReport(p, "stores", "view")).toBe(true);
    expect(canUseReport(p, "stores", "export")).toBe(false);
    expect(canUseReport(p, "inventory", "view")).toBe(false);
    expect(canUseReport(new Set(["kpi:view", "reports:export"]), "stores", "export")).toBe(true);
  });
});
