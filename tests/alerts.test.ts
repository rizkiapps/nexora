import { describe, expect, it } from "vitest";
import { evaluateAlerts, type StoreMonth } from "@/lib/kpi/alerts";

const th = { scrMinPct: 10, declinePct: 10, paceWarnPct: 90, trafficMissingDays: 2 };
const base: StoreMonth = {
  storeId: "s", storeName: "S", net: 50, lyNet: 50, monthTarget: 100,
  invoicesOnTrafficDays: 15, traffic: 100, trafficDays: 15, elapsedDays: 15, daysInMonth: 30, missingTrafficDays: 0,
};
const kinds = (r: Partial<StoreMonth>) => evaluateAlerts([{ ...base, ...r }], th).map((a) => a.kind);

describe("evaluateAlerts", () => {
  it("is quiet when everything is on track", () => expect(kinds({})).toEqual([]));
  it("flags an achieved target", () => expect(kinds({ net: 120 })).toEqual(["targetAchieved"]));
  it("projects month-end from the run rate", () => {
    // 40 in 15 of 30 days → projected 80 of 100 = 80% < 90%
    const a = evaluateAlerts([{ ...base, net: 40, lyNet: 40 }], th);
    expect(a[0]).toMatchObject({ kind: "behindPace", value: 80, severity: "warning" });
  });
  it("doesn't judge pace in the first two days of a month", () => expect(kinds({ net: 1, lyNet: 1, elapsedDays: 2 })).toEqual([]));
  it("flags a decline beyond the threshold vs last year", () => expect(kinds({ lyNet: 60 })).toContain("salesDecline"));
  it("flags low conversion only when traffic exists", () => {
    expect(kinds({ invoicesOnTrafficDays: 5 })).toContain("lowConversion");
    expect(kinds({ invoicesOnTrafficDays: 5, traffic: 0, trafficDays: 0 })).not.toContain("lowConversion");
  });
  it("reminds about missing traffic past the allowance", () => {
    expect(kinds({ missingTrafficDays: 2 })).not.toContain("trafficMissing");
    expect(kinds({ missingTrafficDays: 3 })).toContain("trafficMissing");
  });
  it("skips target rules when there is no target (missing ≠ zero)", () => expect(kinds({ monthTarget: null, net: 1, lyNet: 1 })).toEqual([]));
});
