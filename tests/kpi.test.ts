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
