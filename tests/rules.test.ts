import { describe, expect, it } from "vitest";
import { parsePrice } from "@/lib/money";
import { planTransfer, storeOnDate } from "@/lib/staff-rules";
import { canManageRole } from "@/lib/user-rules";
import { ACTIONS, DEFAULT_ROLE_PERMISSIONS, RESOURCES, ROLE_CODES } from "@/lib/permissions";
import { DICTS } from "@/lib/i18n/dict";
import { translator } from "@/lib/i18n";
import { MODULES } from "@/lib/nav";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("parsePrice", () => {
  it.each([
    ["1.250.000", 1250000],
    ["1250000", 1250000],
    ["Rp 1.250.000", 1250000],
    ["1.250.000,50", 1250000.5],
    ["1250000.5", 1250000.5],
    ["250.000", 250000],
    ["0", 0],
    ["12,5", 12.5],
  ])("%s → %d", (input, expected) => expect(parsePrice(input)).toBe(expected));

  it.each(["", "abc", "1,2,3", "12a"])("rejects %j", (input) => expect(parsePrice(input)).toBeNaN());
});

describe("planTransfer", () => {
  const open = { storeId: "A", startDate: d("2024-01-01") };

  it("closes the open assignment the day before the new one", () => {
    const p = planTransfer(open, "B", d("2026-12-18"));
    expect(p).toEqual({ ok: true, closeOpenAt: d("2026-12-17") });
  });
  it("needs nothing closed when there is no open assignment", () => {
    expect(planTransfer(null, "B", d("2026-12-18"))).toEqual({ ok: true, closeOpenAt: null });
  });
  it("rejects a transfer to the same store", () => {
    expect(planTransfer(open, "A", d("2026-12-18"))).toMatchObject({ ok: false, error: "staff.sameStore" });
  });
  it("rejects a date on or before the current start", () => {
    expect(planTransfer(open, "B", d("2024-01-01"))).toMatchObject({ ok: false, error: "staff.dateBeforeCurrent" });
    expect(planTransfer(open, "B", d("2023-06-01"))).toMatchObject({ ok: false, error: "staff.dateBeforeCurrent" });
  });
});

describe("storeOnDate (history survives transfers)", () => {
  const history = [
    { storeId: "A", startDate: d("2024-01-01"), endDate: d("2026-12-17") },
    { storeId: "B", startDate: d("2026-12-18"), endDate: null },
  ];
  it("attributes past dates to the old store and later dates to the new one", () => {
    expect(storeOnDate(history, d("2025-06-01"))).toBe("A");
    expect(storeOnDate(history, d("2026-12-17"))).toBe("A");
    expect(storeOnDate(history, d("2026-12-18"))).toBe("B");
    expect(storeOnDate(history, d("2023-01-01"))).toBeNull();
  });
});

describe("canManageRole", () => {
  const sm = { roleCode: "STORE_MANAGER", roleLevel: 50 };
  it("allows managing lower roles only", () => {
    expect(canManageRole(sm, { code: "SUPERVISOR", level: 40 })).toBe(true);
    expect(canManageRole(sm, { code: "STORE_MANAGER", level: 50 })).toBe(false);
    expect(canManageRole(sm, { code: "MANAGEMENT", level: 90 })).toBe(false);
  });
  it("lets Super Admin manage everyone", () => {
    expect(canManageRole({ roleCode: "SUPER_ADMIN", roleLevel: 100 }, { code: "SUPER_ADMIN", level: 100 })).toBe(true);
  });
});

describe("permission matrix", () => {
  const valid = new Set(RESOURCES.flatMap((r) => ACTIONS.map((a) => `${r}:${a}`)));
  it("only references existing permissions", () => {
    for (const code of ROLE_CODES) for (const p of DEFAULT_ROLE_PERMISSIONS[code]) expect(valid.has(p), `${code} ${p}`).toBe(true);
  });
  it("gives Super Admin everything", () => {
    expect(new Set(DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN).size).toBe(valid.size);
  });
  it("lets every role create a store, but only Super Admin/Management deactivate one", () => {
    for (const code of ROLE_CODES) expect(DEFAULT_ROLE_PERMISSIONS[code]).toContain("store:create");
    const canDelete = ROLE_CODES.filter((c) => DEFAULT_ROLE_PERMISSIONS[c].includes("store:delete"));
    expect(canDelete.sort()).toEqual(["MANAGEMENT", "SUPER_ADMIN"]);
  });
  it("keeps the audit trail away from Staff and Supervisors", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.STAFF.some((p) => p.startsWith("audit:"))).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.SUPERVISOR.some((p) => p.startsWith("audit:"))).toBe(false);
  });
});

describe("i18n", () => {
  it("has every key in both languages", () => {
    expect(Object.keys(DICTS.en).sort()).toEqual(Object.keys(DICTS.id).sort());
  });
  it("keeps the module names identical in both languages (spec: 12 + Customer Intelligence & Visual Merchandising)", () => {
    for (const m of MODULES) expect(DICTS.en[m.label]).toBe(DICTS.id[m.label]);
    expect(MODULES).toHaveLength(14);
  });
  it("interpolates variables", () => {
    expect(translator("en")("soon.title", { n: 3 })).toBe("This module is built in Phase 3");
  });
});

describe("SKU format", () => {
  it("accepts brand codes with * and rejects spaces or odd symbols", async () => {
    const { isValidSku } = await import("@/lib/catalog-rules");
    for (const ok of ["AQ8*09001", "Aq8*09001", "DEMO-TR-001", "KA1.09/003", "SR+21"]) expect(isValidSku(ok), ok).toBe(true);
    for (const bad of ["AQ8 09001", "AQ8#1", "", "a,b"]) expect(isValidSku(bad), bad).toBe(false);
  });
});

describe("sales history import rules", () => {
  it("reads months in common spreadsheet formats", async () => {
    const { normalizeMonth } = await import("@/lib/history-rules");
    expect(normalizeMonth("2025-12")).toBe("2025-12-01");
    expect(normalizeMonth("2025-3")).toBe("2025-03-01");
    expect(normalizeMonth("12/2025")).toBe("2025-12-01");
    expect(normalizeMonth(new Date(Date.UTC(2025, 6, 15)))).toBe("2025-07-01");
    expect(normalizeMonth("2025-13")).toBeNull();
    expect(normalizeMonth("Desember")).toBeNull();
  });
  it("validates rows and reports the sheet row number", async () => {
    const { parseHistoryRows } = await import("@/lib/history-rules");
    const lookups = { storeByCode: new Map([["GBM", "s1"]]), categoryByKey: new Map([["TRAVEL", "c1"], ["TRAVEL COLLECTION", "c1"]]), today: "2026-12-19" };
    const { valid, issues } = parseHistoryRows(
      [
        ["gbm", "2025-12", "Travel Collection", "125.000.000", 40, 55],
        ["GBM", "2025-11", "TRAVEL", 98000000, "", ""],
        ["XXX", "2025-11", "TRAVEL", 1, null, null],
        ["GBM", "2027-01", "TRAVEL", 1, null, null],
        ["GBM", "2025-10", "TRAVEL", "-5", null, null],
        ["GBM", "2025-12", "TRAVEL", 1, null, null],
        [null, null, null, null, null, null],
        ["GBM", "2025-09", "TRAVEL", null, null, null],
      ],
      lookups,
    );
    expect(valid).toEqual([
      { storeId: "s1", month: "2025-12-01", categoryId: "c1", net: 125_000_000, invoices: 40, units: 55 },
      { storeId: "s1", month: "2025-11-01", categoryId: "c1", net: 98_000_000, invoices: null, units: null },
    ]);
    expect(issues.map((x) => [x.row, x.key])).toEqual([
      [4, "history.badStore"],
      [5, "history.futureMonth"],
      [6, "history.badNet"],
      [7, "history.duplicate"],
    ]);
  });
});

describe("customer phone masking", () => {
  it("keeps only the prefix and last digits", async () => {
    const { maskPhone } = await import("@/lib/privacy");
    expect(maskPhone("081234567890")).toBe("0812•••••890");
    expect(maskPhone("+62 812 3456 789")).toBe("+628••••••789");
    expect(maskPhone("12345")).toBe("•••45");
    expect(maskPhone(null)).toBeNull();
  });
});

describe("customer insights", () => {
  it("flags low capture and compares spend between customer types", async () => {
    const { customerInsights } = await import("@/lib/customer-insights");
    const i = customerInsights({
      invoices: 100,
      withCountry: 40,
      withPhone: 10,
      customers: 20,
      newCustomers: 15,
      repeaters: 3,
      types: [
        { type: "LOCAL", invoices: 30, net: 30_000_000 },
        { type: "INTERNATIONAL_TOURIST", invoices: 10, net: 20_000_000 },
        { type: "EXPAT", invoices: 2, net: 9_000_000 },
      ],
      topForeign: { country: "SG", growth: 12.5 },
    });
    expect(i.map((x) => x.key)).toEqual(["ci.lowCapture", "ci.lowPhone", "ci.newVsReturning", "ci.repeat", "ci.atvGap", "ci.topForeignGrowth"]);
    expect(i.find((x) => x.key === "ci.atvGap")!.vars).toMatchObject({ hi: "INTERNATIONAL_TOURIST", lo: "LOCAL", x: 2 }); // EXPAT ignored (< 5 invoices)
    expect(customerInsights({ invoices: 0, withCountry: 0, withPhone: 0, customers: 0, newCustomers: 0, repeaters: 0, types: [], topForeign: null })).toEqual([]);
  });
});

describe("visual merchandising states", () => {
  it("uses the latest submission, else pending / overdue by due date", async () => {
    const { storeState, summarize } = await import("@/lib/vm-rules");
    expect(storeState({ status: "APPROVED" }, "2026-12-01", "2026-12-19")).toBe("APPROVED");
    expect(storeState({ status: "REVISION" }, null, "2026-12-19")).toBe("REVISION");
    expect(storeState(null, "2026-12-20", "2026-12-19")).toBe("PENDING");
    expect(storeState(null, "2026-12-18", "2026-12-19")).toBe("OVERDUE");
    expect(storeState(null, null, "2026-12-19")).toBe("PENDING");
    expect(summarize(["APPROVED", "APPROVED", "PENDING", "REVISION"])).toMatchObject({ APPROVED: 2, PENDING: 1, REVISION: 1, total: 4, donePct: 50 });
  });
});
