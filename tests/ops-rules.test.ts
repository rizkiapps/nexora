import { describe, expect, it } from "vitest";
import {
  averageScore, breakOverrun, canMove, checklistProgress, classifyStock, lateMinutes, needsApproval,
  periodStock, resolveAttendance, signedQuantity, skillGaps, suggestedReorder,
} from "@/lib/ops-rules";

describe("assessments", () => {
  it("averages valid 1–5 scores and finds gaps below 3", () => {
    expect(averageScore([4, 5, 3])).toBe(4);
    expect(averageScore([4, 9, 0])).toBe(4);
    expect(averageScore([])).toBeNull();
    expect(skillGaps([{ score: 2 }, { score: 3 }, { score: 1 }])).toHaveLength(2);
  });
});

describe("attendance", () => {
  it("computes lateness beyond the grace period", () => {
    expect(lateMinutes("10:00", "10:12")).toBe(12);
    expect(lateMinutes("10:00", "10:04", 5)).toBe(0);
    expect(lateMinutes("10:00", "09:50")).toBe(0);
    expect(lateMinutes("10:00", null)).toBe(0);
  });
  it("keeps status and lateness consistent", () => {
    expect(resolveAttendance({ status: "PRESENT", scheduledStart: "10:00", checkIn: "10:20" })).toEqual({ status: "LATE", lateMinutes: 20 });
    expect(resolveAttendance({ status: "LATE", scheduledStart: "10:00", checkIn: "09:58" })).toEqual({ status: "PRESENT", lateMinutes: 0 });
    expect(resolveAttendance({ status: "SICK", scheduledStart: "10:00", checkIn: "11:00" })).toEqual({ status: "SICK", lateMinutes: 0 });
  });
  it("measures break overrun", () => {
    expect(breakOverrun(75, 60)).toBe(15);
    expect(breakOverrun(50, 60)).toBe(0);
    expect(breakOverrun(null, 60)).toBe(0);
  });
});

describe("discipline stages", () => {
  it("only moves forward one step, and formal action needs verification", () => {
    expect(canMove("OBSERVATION", "REPORTED")).toBe(true);
    expect(canMove("OBSERVATION", "FORMAL_ACTION")).toBe(false);
    expect(canMove("REPORTED", "FORMAL_ACTION")).toBe(false);
    expect(canMove("VERIFIED", "FORMAL_ACTION")).toBe(true);
    expect(canMove("FORMAL_ACTION", "DISMISSED")).toBe(false);
    expect(needsApproval("REPORTED")).toBe(false);
    expect(needsApproval("VERIFIED")).toBe(true);
  });
});

describe("inventory", () => {
  it("signs quantities by movement type", () => {
    expect(signedQuantity("IN", 5)).toBe(5);
    expect(signedQuantity("OUT", 5)).toBe(-5);
    expect(signedQuantity("SALE", 2)).toBe(-2);
    expect(signedQuantity("ADJUSTMENT", -3)).toBe(-3);
  });
  it("Closing = Opening + Incoming − Outgoing + Adjustments", () => {
    const moves = [
      { date: "2026-11-30", type: "OPENING" as const, quantity: 10 },
      { date: "2026-12-02", type: "IN" as const, quantity: 6 },
      { date: "2026-12-03", type: "SALE" as const, quantity: -4 },
      { date: "2026-12-04", type: "SALE_REVERSAL" as const, quantity: 1 },
      { date: "2026-12-05", type: "ADJUSTMENT" as const, quantity: -2 },
      { date: "2026-12-20", type: "IN" as const, quantity: 50 },
    ];
    const p = periodStock(moves, "2026-12-01", "2026-12-18");
    expect(p).toEqual({ opening: 10, incoming: 6, outgoing: 3, adjustments: -2, closing: 11 });
    expect(p.closing).toBe(p.opening + p.incoming - p.outgoing + p.adjustments);
  });
  it("never assumes stock exists, and classifies using stock AND sales", () => {
    expect(classifyStock({ hasMovements: false, onHand: 0, minStock: 2, soldInWindow: 5, windowDays: 30 }).cls).toBe("NO_DATA");
    expect(classifyStock({ hasMovements: true, onHand: 0, minStock: 2, soldInWindow: 5, windowDays: 30 }).cls).toBe("OUT");
    expect(classifyStock({ hasMovements: true, onHand: 1, minStock: 2, soldInWindow: 5, windowDays: 30 }).cls).toBe("LOW");
    expect(classifyStock({ hasMovements: true, onHand: 10, minStock: 2, soldInWindow: 0, windowDays: 30 }).cls).toBe("SLOW");
    expect(classifyStock({ hasMovements: true, onHand: 40, minStock: 2, soldInWindow: 10, windowDays: 30 })).toEqual({ cls: "SLOW", coverDays: 120 });
    expect(classifyStock({ hasMovements: true, onHand: 5, minStock: 2, soldInWindow: 30, windowDays: 30 })).toEqual({ cls: "FAST", coverDays: 5 });
    expect(classifyStock({ hasMovements: true, onHand: 20, minStock: 2, soldInWindow: 20, windowDays: 30 })).toEqual({ cls: "OK", coverDays: 30 });
  });
  it("suggests a reorder only below the minimum", () => {
    expect(suggestedReorder(5, 3, 10)).toBe(0);
    expect(suggestedReorder(1, 3, 10)).toBe(10);
    expect(suggestedReorder(1, 3, null)).toBe(5);
  });
});

describe("checklists", () => {
  it("is complete only when every required item is checked", () => {
    const p = checklistProgress([{ required: true, checked: true }, { required: false, checked: false }, { required: true, checked: false }]);
    expect(p).toMatchObject({ done: 1, total: 3, complete: false, missingRequired: 1 });
    expect(checklistProgress([{ required: true, checked: true }, { required: false, checked: false }]).complete).toBe(true);
  });
});
