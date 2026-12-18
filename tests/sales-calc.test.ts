import { describe, expect, it } from "vitest";
import { computeLine, resolveDiscount, sumInvoice, centsToDecimal } from "@/lib/sales-calc";
import { parsePrice } from "@/lib/money";
import { daysOfMonth, todayInTz } from "@/lib/dates";

describe("computeLine", () => {
  it("gross = qty × price, net = gross − discount", () => {
    const r = computeLine({ quantity: 2, unitPrice: 4_250_000, discount: 425_000 });
    expect(r).toEqual({ ok: true, line: { quantity: 2, unitPriceCents: 425_000_000, grossCents: 850_000_000, discountCents: 42_500_000, netCents: 807_500_000 } });
  });
  it("has no floating-point drift", () => {
    const r = computeLine({ quantity: 3, unitPrice: "0.10", discount: "0.10" });
    expect(r.ok && r.line.grossCents).toBe(30);
    expect(r.ok && r.line.netCents).toBe(20);
  });
  it("allows a zero discount and a free item", () => {
    expect(computeLine({ quantity: 1, unitPrice: 0, discount: 0 }).ok).toBe(true);
    expect(computeLine({ quantity: 1, unitPrice: 100, discount: "" }).ok).toBe(true);
  });
  it.each([
    [{ quantity: 0, unitPrice: 1, discount: 0 }, "qty"],
    [{ quantity: 1.5, unitPrice: 1, discount: 0 }, "qty"],
    [{ quantity: 1, unitPrice: -1, discount: 0 }, "price"],
    [{ quantity: 1, unitPrice: 100, discount: 101 }, "discount"],
    [{ quantity: 1, unitPrice: 100, discount: -1 }, "discount"],
  ])("rejects %j (%s)", (input, error) => expect(computeLine(input)).toEqual({ ok: false, error }));
});

describe("sumInvoice", () => {
  it("adds units, gross, discount and net across lines", () => {
    const a = computeLine({ quantity: 1, unitPrice: 3_450_000, discount: 0 });
    const b = computeLine({ quantity: 2, unitPrice: 250_000, discount: 50_000 });
    if (!a.ok || !b.ok) throw new Error();
    const t = sumInvoice([a.line, b.line]);
    expect(t).toEqual({ units: 3, grossCents: 395_000_000, discountCents: 5_000_000, netCents: 390_000_000 });
    expect(centsToDecimal(t.netCents)).toBe("3900000.00");
  });
});

describe("resolveDiscount", () => {
  it("reads amounts and percentages of the gross", () => {
    expect(resolveDiscount("50.000", 1_000_000, parsePrice)).toBe(50_000);
    expect(resolveDiscount("10%", 4_250_000, parsePrice)).toBe(425_000);
    expect(resolveDiscount("12,5 %", 1_000_000, parsePrice)).toBe(125_000);
    expect(resolveDiscount("", 1_000_000, parsePrice)).toBe(0);
    expect(resolveDiscount("150%", 1_000, parsePrice)).toBeNaN();
  });
});

describe("dates", () => {
  it("uses the business timezone for 'today'", () => {
    const utcEvening = new Date("2026-12-17T20:00:00Z"); // 03:00 on the 18th in Jakarta
    expect(todayInTz("Asia/Jakarta", utcEvening)).toBe("2026-12-18");
    expect(todayInTz("UTC", utcEvening)).toBe("2026-12-17");
  });
  it("lists the days of a month, leap years included", () => {
    expect(daysOfMonth("2024-02")).toHaveLength(29);
    expect(daysOfMonth("2026-02")).toHaveLength(28);
    expect(daysOfMonth("2026-12").at(-1)).toBe("2026-12-31");
  });
});
