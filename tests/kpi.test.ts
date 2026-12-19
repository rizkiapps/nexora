import { describe, expect, it } from "vitest";
import { monthsInRange, resolvePeriod, shiftYears } from "@/lib/kpi/periods";
import { computeKpis, EMPTY_TOTALS, growth, achievement, type Totals } from "@/lib/kpi/formulas";
import { lflEligibility } from "@/lib/kpi/lfl";

const S = { weekStart: 1, fiscalYearStartMonth: 1 };
const conv = { ept: "NET_SALES_PER_TRAFFIC", aur: "NET_SALES_PER_UNIT" } as const;

describe("resolvePeriod", () => {
  it("month-to-date compares with the same number of days", () => {
    const p = resolvePeriod("month", "2026-12-10", "2026-12-18", S);
    expect(p.full).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(p.current).toEqual({ from: "2026-12-01", to: "2026-12-18" });
    expect(p.toDate).toBe(true);
    expect(p.previous).toEqual({ from: "2026-11-01", to: "2026-11-18" });
    expect(p.lastYear).toEqual({ from: "2025-12-01", to: "2025-12-18" });
  });
  it("a finished month uses whole months; previous is capped at its own end", () => {
    const p = resolvePeriod("month", "2026-03-15", "2026-12-18", S);
    expect(p.current).toEqual({ from: "2026-03-01", to: "2026-03-31" });
    expect(p.previous).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("weeks start on the configured day", () => {
    expect(resolvePeriod("week", "2026-12-17", "2027-01-01", S).full).toEqual({ from: "2026-12-14", to: "2026-12-20" }); // Monday
    expect(resolvePeriod("week", "2026-12-17", "2027-01-01", { ...S, weekStart: 0 }).full).toEqual({ from: "2026-12-13", to: "2026-12-19" }); // Sunday
  });
  it("quarters, semesters and years follow the fiscal start month", () => {
    expect(resolvePeriod("quarter", "2026-05-10", "2027-01-01", S).full).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect(resolvePeriod("semester", "2026-08-10", "2027-01-01", S).full).toEqual({ from: "2026-07-01", to: "2026-12-31" });
    const fyApril = { ...S, fiscalYearStartMonth: 4 };
    expect(resolvePeriod("year", "2026-02-10", "2027-01-01", fyApril).full).toEqual({ from: "2025-04-01", to: "2026-03-31" });
    expect(resolvePeriod("quarter", "2026-02-10", "2027-01-01", fyApril).full).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(resolvePeriod("semester", "2026-02-10", "2027-01-01", fyApril).full).toEqual({ from: "2025-10-01", to: "2026-03-31" });
  });
  it("custom ranges compare with the same length right before", () => {
    const p = resolvePeriod("custom", "2026-12-18", "2026-12-18", S, { from: "2026-12-10", to: "2026-12-16" });
    expect(p.previous).toEqual({ from: "2026-12-03", to: "2026-12-09" });
    expect(p.days).toBe(7);
  });
  it("maps 29 February to 28 February last year", () => {
    expect(shiftYears("2028-02-29", -1)).toBe("2027-02-28");
  });
  it("splits a range into months with day counts (for target proration)", () => {
    expect(monthsInRange({ from: "2026-11-20", to: "2026-12-18" })).toEqual([
      { month: "2026-11-01", daysIn: 11, daysInMonth: 30 },
      { month: "2026-12-01", daysIn: 18, daysInMonth: 31 },
    ]);
  });
});

describe("computeKpis", () => {
  const totals: Totals = {
    ...EMPTY_TOTALS,
    net: 9_000_000, gross: 10_000_000, discount: 1_000_000, invoices: 4, units: 6,
    traffic: 40, invoicesOnTrafficDays: 3, netOnTrafficDays: 8_000_000, grossOnTrafficDays: 9_000_000,
    trafficDays: 2, storeDays: 3,
  };
  it("derives ratios from totals", () => {
    const k = computeKpis(totals, conv);
    expect(k.upt).toBe(1.5);
    expect(k.atv).toBe(2_250_000);
    expect(k.aur).toBe(1_500_000);
    expect(k.discountRate).toBe(10);
  });
  it("uses only days with traffic for SCR and EPT, and reports coverage", () => {
    const k = computeKpis(totals, conv);
    expect(k.scr).toBe(7.5); // 3 / 40
    expect(k.ept).toBe(200_000); // 8,000,000 / 40
    expect(k.trafficCoverage).toBeCloseTo(66.67, 1);
  });
  it("honours the configurable EPT/AUR conventions", () => {
    const k = computeKpis(totals, { ept: "GROSS_SALES_PER_TRAFFIC", aur: "GROSS_SALES_PER_UNIT" });
    expect(k.ept).toBe(225_000);
    expect(k.aur).toBeCloseTo(1_666_666.67, 1);
  });
  it("gives N/A (null) for zero denominators instead of 0 or Infinity", () => {
    const k = computeKpis(EMPTY_TOTALS, conv);
    expect([k.upt, k.atv, k.aur, k.scr, k.ept, k.traffic, k.discountRate]).toEqual([null, null, null, null, null, null, null]);
  });
  it("never averages daily ratios", () => {
    // Day A: 1 invoice / 10 units; day B: 9 invoices / 9 units. Average of daily UPT = 5.5; correct UPT = 19/10.
    const k = computeKpis({ ...EMPTY_TOTALS, invoices: 10, units: 19 }, conv);
    expect(k.upt).toBe(1.9);
  });
});

describe("growth and achievement", () => {
  it("handles zero and missing baselines", () => {
    expect(growth(110, 100)).toBeCloseTo(10);
    expect(growth(100, 0)).toBeNull();
    expect(growth(null, 100)).toBeNull();
    expect(achievement(90, 100)).toBe(90);
    expect(achievement(90, null)).toBeNull();
  });
});

describe("lflEligibility", () => {
  const cur = { from: "2026-12-01", to: "2026-12-18" };
  const ly = { from: "2025-12-01", to: "2025-12-18" };
  it("accepts a mature store", () => expect(lflEligibility({ openingDate: "2022-03-01", closingDate: null }, cur, ly, 12)).toEqual({ ok: true }));
  it("never assumes an unknown opening date", () =>
    expect(lflEligibility({ openingDate: null, closingDate: null }, cur, ly, 12)).toEqual({ ok: false, reason: "noOpeningDate" }));
  it("excludes stores younger than the configured months", () =>
    expect(lflEligibility({ openingDate: "2026-02-01", closingDate: null }, cur, ly, 12)).toEqual({ ok: false, reason: "tooNew" }));
  it("the boundary: opened exactly N months before is comparable", () =>
    expect(lflEligibility({ openingDate: "2025-12-01", closingDate: null }, cur, ly, 12)).toEqual({ ok: true }));
  it("requires being open for the whole last-year period even with a shorter rule", () =>
    expect(lflEligibility({ openingDate: "2025-12-10", closingDate: null }, cur, ly, 6)).toEqual({ ok: false, reason: "notOpenLastYear" }));
  it("excludes stores that closed during the period", () =>
    expect(lflEligibility({ openingDate: "2020-01-01", closingDate: "2026-12-05" }, cur, ly, 12)).toEqual({ ok: false, reason: "closed" }));
});

describe("chart and report buckets", () => {
  it("lists every bucket of the range, including ones with no sales", async () => {
    const { bucketsFor } = await import("@/lib/kpi/periods");
    expect(bucketsFor({ from: "2026-11-30", to: "2026-12-02" }, "day", 1)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    // 2026-12-02 is a Wednesday; Monday weeks start 2026-11-30
    expect(bucketsFor({ from: "2026-12-02", to: "2026-12-15" }, "week", 1)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    // Sunday weeks
    expect(bucketsFor({ from: "2026-12-02", to: "2026-12-07" }, "week", 0)).toEqual(["2026-11-29", "2026-12-06"]);
    expect(bucketsFor({ from: "2026-01-15", to: "2026-03-02" }, "month", 1)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
  });
  it("pairs last year by date, keeping the weekday for weeks", async () => {
    const { lastYearBucket } = await import("@/lib/kpi/periods");
    expect(lastYearBucket("2026-03-01", "month")).toBe("2025-03-01");
    expect(lastYearBucket("2028-02-29", "day")).toBe("2027-02-28");
    const w = lastYearBucket("2026-11-30", "week");
    expect(w).toBe("2025-12-01");
    expect(new Date(`${w}T00:00:00Z`).getUTCDay()).toBe(1); // still a Monday
  });
});

describe("manual sales history", () => {
  const rows = [
    { storeId: "a", categoryId: "travel", month: "2025-12-01", net: 3_100_000, invoices: 31, units: 62 },
    { storeId: "a", categoryId: "ladies", month: "2025-12-01", net: 620_000, invoices: null, units: null },
    { storeId: "b", categoryId: "travel", month: "2025-11-01", net: 3_000_000, invoices: 30, units: 30 },
  ];
  it("prorates a month by the days the range covers", async () => {
    const { monthFactor } = await import("@/lib/kpi/history");
    expect(monthFactor("2025-12-01", { from: "2025-12-01", to: "2025-12-18" })).toBeCloseTo(18 / 31);
    expect(monthFactor("2025-12-01", { from: "2025-01-01", to: "2025-12-31" })).toBe(1);
    expect(monthFactor("2025-11-01", { from: "2025-12-01", to: "2025-12-18" })).toBe(0);
    expect(monthFactor("2024-02-01", { from: "2024-02-15", to: "2024-03-10" })).toBeCloseTo(15 / 29);
  });
  it("aggregates per store and keeps sales without counts out of ATV/AUR", async () => {
    const { aggregateHistory } = await import("@/lib/kpi/history");
    const m = aggregateHistory(rows, { from: "2025-12-01", to: "2025-12-31" }, (x) => x.storeId);
    expect(m.get("a")).toEqual({ net: 3_720_000, invoices: 31, units: 62, netWithoutInvoices: 620_000, netWithoutUnits: 620_000 });
    expect(m.has("b")).toBe(false);
    const k = computeKpis({ ...EMPTY_TOTALS, ...m.get("a")!, gross: 3_720_000 }, conv);
    expect(k.atv).toBe(100_000); // 3,100,000 / 31 — the 620,000 without invoices is left out
    expect(k.net).toBe(3_720_000);
  });
  it("spreads a month evenly for daily charts", async () => {
    const { dailyHistory } = await import("@/lib/kpi/history");
    const d = dailyHistory([rows[0]], { from: "2025-12-30", to: "2026-01-02" });
    expect([...d.keys()]).toEqual(["2025-12-30", "2025-12-31"]);
    expect(d.get("2025-12-31")!.net).toBeCloseTo(100_000);
  });
});

describe("KPI diagnosis", () => {
  const k = (x: Partial<Totals>) => computeKpis({ ...EMPTY_TOTALS, storeDays: 30, ...x }, conv);
  // 100 invoices, 150 units, 150M net → ATV 1.5M, UPT 1.5, AUR 1M; traffic 1000 → SCR 10%
  const cur = k({ net: 150_000_000, gross: 150_000_000, invoices: 100, units: 150, traffic: 1000, invoicesOnTrafficDays: 100, netOnTrafficDays: 150_000_000, trafficDays: 30 });
  const ly = k({ net: 160_000_000, gross: 160_000_000, invoices: 100, units: 160, traffic: 1200, invoicesOnTrafficDays: 100, netOnTrafficDays: 160_000_000, trafficDays: 30 });
  it("quantifies each shortfall with the KPI identities and prefers targets", async () => {
    const { diagnose } = await import("@/lib/kpi/diagnosis");
    const d = diagnose({ cur, ly, targets: { net: 200_000_000, scr: 12, upt: 1.8, atv: null }, remainingDays: 10 });
    const by = Object.fromEntries(d.map((x) => [x.kpi, x]));
    expect(d[0].kpi).toBe("net");
    expect(by.net).toMatchObject({ benchmarkKind: "target", impact: 50_000_000, perDayNeeded: 5_000_000 });
    expect(by.scr.impact).toBeCloseTo(1000 * 0.02 * 1_500_000); // 20 more invoices × ATV
    expect(by.upt.impact).toBeCloseTo(100 * 0.3 * 1_000_000); // 0.3 units × 100 invoices × AUR
    expect(by.atv).toMatchObject({ benchmarkKind: "ly", impact: 10_000_000 }); // no ATV target → last year 1.6M
    expect(by.traffic.impact).toBeCloseTo(200 * 0.1 * 1_500_000);
    expect(by.net.actions).toEqual(["diag.act.net.1", "diag.act.net.2", "diag.act.net.3"]);
  });
  it("is quiet when everything meets its benchmark, and skips KPIs without data", async () => {
    const { diagnose } = await import("@/lib/kpi/diagnosis");
    expect(diagnose({ cur, ly: cur, targets: { net: null, scr: null, upt: null, atv: null }, remainingDays: 0 }).map((x) => x.kpi)).toEqual([]);
    const noTraffic = k({ net: 1, invoices: 1, units: 1 });
    expect(diagnose({ cur: noTraffic, ly: noTraffic, targets: { net: null, scr: 15, upt: null, atv: null }, remainingDays: 0 }).some((x) => x.kpi === "scr")).toBe(false);
  });
});

describe("staff next actions", () => {
  it("names the figure behind each action", async () => {
    const { staffActions } = await import("@/lib/staff-actions");
    const m = staffActions(
      [
        { staffId: "a", net: 120, invoices: 10, units: 20, target: 100 },
        { staffId: "b", net: 40, invoices: 10, units: 10, target: 100 },
        { staffId: "c", net: 0, invoices: 0, units: 0, target: null },
      ],
      { paceWarnPct: 90, remainingDays: 4 },
    );
    expect(m.get("a")!.map((x) => x.key)).toEqual(["staffa.achieved"]);
    expect(m.get("b")!.map((x) => x.key)).toEqual(["staffa.behind", "staffa.upt", "staffa.atv"]);
    expect(m.get("b")![0].vars.perDay).toBe(15); // (100 − 40) / 4 days
    expect(m.get("c")!.map((x) => x.key)).toEqual(["staffa.noSales"]);
  });
});
