/**
 * Database-level guarantees. These must hold even if application code has a bug.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

let db: PrismaClient;
const d = (s: string) => new Date(`${s}T00:00:00Z`);

beforeAll(async () => {
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL! }) });
});
afterAll(async () => {
  await db.$disconnect();
});

/**
 * Hand-written guards live only in SQL migrations; Prisma's schema can't express them,
 * and `prisma migrate dev` once dropped one as "drift". If a generated migration ever
 * removes another, this test fails.
 */
describe("hand-written database guards", () => {
  it("are all present after migrating", async () => {
    const triggers = (await db.$queryRaw<{ n: string }[]>`SELECT tgname AS n FROM pg_trigger WHERE NOT tgisinternal`).map((r) => r.n);
    expect(triggers).toEqual(
      expect.arrayContaining([
        "audit_logs_no_update",
        "transactions_void_is_final",
        "transactions_no_delete",
        "operational_checklists_approved_final",
        "inventory_movements_append_only",
      ]),
    );
    const indexes = (await db.$queryRaw<{ n: string }[]>`SELECT indexname AS n FROM pg_indexes WHERE schemaname = 'public'`).map((r) => r.n);
    expect(indexes).toEqual(expect.arrayContaining(["staff_store_assignments_one_open_per_staff", "transactions_store_invoice_ci_key", "sales_targets_unique_key"]));
    const checks = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_constraint WHERE contype = 'c'`;
    expect(Number(checks[0].n)).toBeGreaterThanOrEqual(30);
  });
});

describe("audit_logs", () => {
  it("is append-only: UPDATE and DELETE are rejected by the database", async () => {
    const row = await db.auditLog.create({ data: { action: "CREATE", entity: "test", entityId: "x" } });
    await expect(db.auditLog.update({ where: { id: row.id }, data: { action: "HACKED" } })).rejects.toThrow(/append-only/);
    await expect(db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(db.$executeRawUnsafe(`DELETE FROM audit_logs`)).rejects.toThrow(/append-only/);
    expect(await db.auditLog.count({ where: { id: row.id } })).toBe(1);
  });
});

describe("stores and staff history", () => {
  it("keeps history when a store is renamed and deactivated", async () => {
    const store = await db.store.create({ data: { code: "T01", name: "Old Name", openingDate: d("2024-05-01") } });
    const staff = await db.staff.create({ data: { employeeCode: "T-E1", fullName: "Tester" } });
    await db.staffStoreAssignment.create({ data: { staffId: staff.id, storeId: store.id, startDate: d("2024-05-01") } });

    await db.store.update({ where: { id: store.id }, data: { name: "New Name", isActive: false } });
    const a = await db.staffStoreAssignment.findFirstOrThrow({ where: { staffId: staff.id }, include: { store: true } });
    expect(a.store.id).toBe(store.id);
    expect(a.store.name).toBe("New Name");
  });

  it("cannot delete a store that has history (no cascade)", async () => {
    const store = await db.store.findUniqueOrThrow({ where: { code: "T01" } });
    await expect(db.store.delete({ where: { id: store.id } })).rejects.toThrow();
  });

  it("stores @db.Date values without timezone shift", async () => {
    const s = await db.store.findUniqueOrThrow({ where: { code: "T01" } });
    expect(s.openingDate?.toISOString()).toBe("2024-05-01T00:00:00.000Z");
  });

  it("allows only one open assignment per staff member", async () => {
    const staff = await db.staff.findUniqueOrThrow({ where: { employeeCode: "T-E1" } });
    const other = await db.store.create({ data: { code: "T02", name: "Other" } });
    await expect(
      db.staffStoreAssignment.create({ data: { staffId: staff.id, storeId: other.id, startDate: d("2025-01-01") } }),
    ).rejects.toThrow();
    // A closed one is fine.
    await expect(
      db.staffStoreAssignment.create({ data: { staffId: staff.id, storeId: other.id, startDate: d("2023-01-01"), endDate: d("2023-12-31") } }),
    ).resolves.toBeTruthy();
  });

  it("rejects an assignment that ends before it starts", async () => {
    const staff = await db.staff.create({ data: { employeeCode: "T-E2", fullName: "Tester 2" } });
    const store = await db.store.findUniqueOrThrow({ where: { code: "T02" } });
    await expect(
      db.staffStoreAssignment.create({ data: { staffId: staff.id, storeId: store.id, startDate: d("2025-02-01"), endDate: d("2025-01-01") } }),
    ).rejects.toThrow();
  });

  it("rejects duplicate store codes and employee IDs", async () => {
    await expect(db.store.create({ data: { code: "T01", name: "Dup" } })).rejects.toThrow();
    await expect(db.staff.create({ data: { employeeCode: "T-E1", fullName: "Dup" } })).rejects.toThrow();
  });
});

describe("products", () => {
  it("rejects duplicate SKUs and negative prices", async () => {
    const cat = await db.category.create({ data: { code: "TC", name: "Test Category" } });
    await db.product.create({ data: { sku: "SKU-1", name: "P1", categoryId: cat.id, unitPrice: 100 } });
    await expect(db.product.create({ data: { sku: "SKU-1", name: "P1 dup", categoryId: cat.id, unitPrice: 100 } })).rejects.toThrow();
    await expect(db.product.create({ data: { sku: "SKU-2", name: "P2", categoryId: cat.id, unitPrice: -1 } })).rejects.toThrow();
  });

  it("cannot delete a category that still has products", async () => {
    const cat = await db.category.findUniqueOrThrow({ where: { code: "TC" } });
    await expect(db.category.delete({ where: { id: cat.id } })).rejects.toThrow();
  });

  it("keeps money exact (Decimal, not float)", async () => {
    const cat = await db.category.findUniqueOrThrow({ where: { code: "TC" } });
    const p = await db.product.create({ data: { sku: "SKU-3", name: "P3", categoryId: cat.id, unitPrice: "1250000.10" } });
    expect(p.unitPrice.toString()).toBe("1250000.1");
  });
});
