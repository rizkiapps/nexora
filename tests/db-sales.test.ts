/**
 * Sales guarantees enforced by the database itself (Phase 2).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

let db: PrismaClient;
const d = (s: string) => new Date(`${s}T00:00:00Z`);
let storeId = "";
let staffId = "";
let productId = "";
let categoryId = "";

const line = (o: Partial<{ quantity: number; unitPrice: string; gross: string; discount: string; net: string }> = {}) => ({
  lineNo: 1,
  productId,
  sku: "S-1",
  productName: "P",
  categoryId,
  quantity: 2,
  unitPrice: "100.00",
  gross: "200.00",
  discount: "20.00",
  net: "180.00",
  ...o,
});
const sale = (invoiceNo: string, items = [line()]) => ({
  storeId,
  invoiceNo,
  date: d("2026-01-10"),
  salespersonId: staffId,
  units: 2,
  grossTotal: "200.00",
  discountTotal: "20.00",
  netTotal: "180.00",
  items: { create: items },
});

beforeAll(async () => {
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL! }) });
  storeId = (await db.store.create({ data: { code: "S-SALES", name: "Sales Test" } })).id;
  staffId = (await db.staff.create({ data: { employeeCode: "S-E1", fullName: "Seller" } })).id;
  categoryId = (await db.category.create({ data: { code: "S-CAT", name: "Sales Cat" } })).id;
  productId = (await db.product.create({ data: { sku: "S-1", name: "P", categoryId, unitPrice: 100 } })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

describe("transactions", () => {
  it("accepts a consistent invoice", async () => {
    await expect(db.transaction.create({ data: sale("INV-1") })).resolves.toBeTruthy();
  });

  it("rejects a duplicate invoice number in the same store, ignoring case", async () => {
    await expect(db.transaction.create({ data: sale("inv-1") })).rejects.toThrow();
  });

  it("allows the same invoice number in another store", async () => {
    const other = await db.store.create({ data: { code: "S-OTHER", name: "Other" } });
    await expect(db.transaction.create({ data: { ...sale("INV-1"), storeId: other.id } })).resolves.toBeTruthy();
  });

  it.each([
    ["gross ≠ qty × price", { gross: "150.00", net: "130.00" }],
    ["discount > gross", { discount: "250.00", net: "-50.00" }],
    ["net ≠ gross − discount", { net: "200.00" }],
    ["zero quantity", { quantity: 0, gross: "0.00", discount: "0.00", net: "0.00" }],
  ])("rejects a line where %s", async (_, o) => {
    await expect(db.transaction.create({ data: sale(`INV-BAD-${Math.random()}`, [line(o)]) })).rejects.toThrow();
  });

  it("rejects inconsistent invoice totals", async () => {
    await expect(db.transaction.create({ data: { ...sale("INV-TOT"), netTotal: "999.00" } })).rejects.toThrow();
  });

  it("can never be deleted", async () => {
    const t = await db.transaction.findFirstOrThrow({ where: { invoiceNo: "INV-1", storeId } });
    await expect(db.transaction.delete({ where: { id: t.id } })).rejects.toThrow(/void them instead/);
  });

  it("is final once voided", async () => {
    const t = await db.transaction.create({ data: sale("INV-VOID") });
    await db.transaction.update({ where: { id: t.id }, data: { status: "VOID", voidedAt: new Date(), voidReason: "test" } });
    await expect(db.transaction.update({ where: { id: t.id }, data: { status: "COMPLETED", voidedAt: null } })).rejects.toThrow(/void/);
    await expect(db.transaction.update({ where: { id: t.id }, data: { notes: "edit" } })).rejects.toThrow(/void/);
  });

  it("requires voided_at exactly when status is VOID", async () => {
    const t = await db.transaction.create({ data: sale("INV-V2") });
    await expect(db.transaction.update({ where: { id: t.id }, data: { status: "VOID" } })).rejects.toThrow();
  });
});

describe("traffic", () => {
  it("is one non-negative count per store per day; zero is a real value", async () => {
    await db.dailyTraffic.create({ data: { storeId, date: d("2026-01-10"), count: 0 } });
    await expect(db.dailyTraffic.create({ data: { storeId, date: d("2026-01-10"), count: 5 } })).rejects.toThrow();
    await expect(db.dailyTraffic.create({ data: { storeId, date: d("2026-01-11"), count: -1 } })).rejects.toThrow();
    expect((await db.dailyTraffic.findFirstOrThrow({ where: { storeId, date: d("2026-01-10") } })).count).toBe(0);
  });
});

describe("targets", () => {
  const base = () => ({ storeId, month: d("2026-01-01"), metric: "NET_SALES" as const, scope: "STORE" as const, value: "1000" });
  it("allows one store target per month and metric (NULL scope columns count as equal)", async () => {
    await db.salesTarget.create({ data: base() });
    await expect(db.salesTarget.create({ data: base() })).rejects.toThrow();
  });
  it("rejects zero values, mid-month dates and inconsistent scope", async () => {
    await expect(db.salesTarget.create({ data: { ...base(), metric: "UPT", value: "0" } })).rejects.toThrow();
    await expect(db.salesTarget.create({ data: { ...base(), metric: "UPT", month: d("2026-01-15") } })).rejects.toThrow();
    await expect(db.salesTarget.create({ data: { ...base(), metric: "UPT", scope: "CATEGORY" } })).rejects.toThrow();
    await expect(db.salesTarget.create({ data: { ...base(), metric: "ATV", scope: "STAFF", staffId } })).resolves.toBeTruthy();
  });
});

describe("encoding", () => {
  it("stores names in any script (UTF-8 database)", async () => {
    const c = await db.customer.create({ data: { name: "王小明 · Müller · محمد · 김민준" } });
    expect((await db.customer.findUniqueOrThrow({ where: { id: c.id } })).name).toBe("王小明 · Müller · محمد · 김민준");
  });
});
