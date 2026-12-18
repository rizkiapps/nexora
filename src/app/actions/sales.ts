"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit, snapshot } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { getSettings } from "@/lib/settings";
import { computeLine, sumInvoice, centsToDecimal, type LineResult } from "@/lib/sales-calc";
import { dateFromIso, isoDate, todayInTz } from "@/lib/dates";
import { COUNTRY_SET, CUSTOMER_TYPES } from "@/lib/countries";
import type { Prisma } from "@/generated/prisma/client";
import { postSaleMovements } from "@/lib/inventory";

const ItemSchema = z.object({
  productId: z.string().min(1, "common.required"),
  quantity: z.coerce.number(),
  unitPrice: z.union([z.string(), z.number()]),
  discount: z.union([z.string(), z.number()]).default(0),
});

const PayloadSchema = z.object({
  storeId: z.string().min(1, "common.required"),
  date: z.string().refine(isoDate, "common.required"),
  invoiceNo: z
    .string()
    .trim()
    .min(1, "common.required")
    .max(40)
    .regex(/^[A-Za-z0-9._/#-]+$/, "sales.invoiceFormat"),
  salespersonId: z.string().min(1, "sales.needSalesperson"),
  customer: z
    .object({
      country: z.string().trim().toUpperCase().optional().default(""),
      city: z.string().trim().max(80).optional().default(""),
      type: z.string().optional().default(""),
      name: z.string().trim().max(120).optional().default(""),
      phone: z.string().trim().max(30).optional().default(""),
    })
    .default({ country: "", city: "", type: "", name: "", phone: "" }),
  notes: z.string().trim().max(500).optional().default(""),
  items: z.array(ItemSchema).min(1, "sales.needItems").max(100),
});
export type SalePayload = z.input<typeof PayloadSchema>;

const normPhone = (p: string) => p.replace(/[^\d+]/g, "");

type Validated = {
  d: z.infer<typeof PayloadSchema>;
  date: Date;
  lines: (LineResult & { productId: string; sku: string; productName: string; categoryId: string })[];
};

/** All server-side checks shared by create and update. Throws UserError with a field key. */
async function validate(raw: unknown, existing?: { id: string; productIds: Set<string> }): Promise<Validated> {
  const d = PayloadSchema.parse(raw);
  await assertStoreAccess(d.storeId);
  const settings = await getSettings();

  const store = await db.store.findUnique({ where: { id: d.storeId } });
  if (!store) throw new UserError("common.required", "storeId");
  if (!existing && !store.isActive) throw new UserError("sales.storeInactive", "storeId");

  // Date: not in the future (business timezone), within the store's open period.
  if (d.date > todayInTz(settings["business.timezone"])) throw new UserError("sales.dateFuture", "date");
  const date = dateFromIso(d.date);
  if (store.openingDate && date < store.openingDate) throw new UserError("sales.dateBeforeOpening", "date");
  if (store.closingDate && date > store.closingDate) throw new UserError("sales.dateAfterClosing", "date");

  // Exactly one salesperson, who worked at this store on that date.
  const assigned = await db.staffStoreAssignment.findFirst({
    where: { staffId: d.salespersonId, storeId: d.storeId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }] },
  });
  if (!assigned) throw new UserError("sales.salespersonNotInStore", "salespersonId");

  // Invoice number unique per store (case-insensitive). The DB enforces it too.
  const dup = await db.transaction.findFirst({
    where: { storeId: d.storeId, invoiceNo: { equals: d.invoiceNo, mode: "insensitive" }, NOT: existing ? { id: existing.id } : undefined },
    select: { id: true },
  });
  if (dup) throw new UserError("sales.dupInvoice", "invoiceNo");

  // Customer fields
  if (d.customer.country && !COUNTRY_SET.has(d.customer.country)) throw new UserError("common.error", "customer.country");
  if (d.customer.type && !CUSTOMER_TYPES.includes(d.customer.type as (typeof CUSTOMER_TYPES)[number])) throw new UserError("common.error", "customer.type");

  // Items: products must exist; new lines must use ACTIVE products.
  const products = await db.product.findMany({ where: { id: { in: d.items.map((i) => i.productId) } } });
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines: Validated["lines"] = [];
  d.items.forEach((it, i) => {
    const p = byId.get(it.productId);
    if (!p) throw new UserError("common.required", `items.${i}.productId`);
    if (p.status !== "ACTIVE" && !existing?.productIds.has(p.id)) throw new UserError("sales.productInactive", `items.${i}.productId`);
    const r = computeLine({ quantity: it.quantity, unitPrice: it.unitPrice, discount: it.discount });
    if (!r.ok) throw new UserError(`sales.line_${r.error}`, `items.${i}.${r.error === "qty" ? "quantity" : r.error === "price" ? "unitPrice" : "discount"}`);
    lines.push({ ...r.line, productId: p.id, sku: p.sku, productName: p.name, categoryId: p.categoryId });
  });
  return { d, date, lines };
}

async function resolveCustomer(tx: Prisma.TransactionClient, c: Validated["d"]["customer"]) {
  const phone = normPhone(c.phone);
  if (!c.name && !phone) return null;
  const data = { name: c.name || undefined, country: c.country || undefined, city: c.city || undefined, type: c.type || undefined };
  if (phone) {
    const cust = await tx.customer.upsert({ where: { phone }, update: data, create: { ...data, phone } });
    return cust.id;
  }
  return (await tx.customer.create({ data })).id;
}

function totalsData(lines: Validated["lines"]) {
  const t = sumInvoice(lines);
  return {
    units: t.units,
    grossTotal: centsToDecimal(t.grossCents),
    discountTotal: centsToDecimal(t.discountCents),
    netTotal: centsToDecimal(t.netCents),
  };
}

function itemsData(lines: Validated["lines"]) {
  return lines.map((l, i) => ({
    lineNo: i + 1,
    productId: l.productId,
    sku: l.sku,
    productName: l.productName,
    categoryId: l.categoryId,
    quantity: l.quantity,
    unitPrice: centsToDecimal(l.unitPriceCents),
    gross: centsToDecimal(l.grossCents),
    discount: centsToDecimal(l.discountCents),
    net: centsToDecimal(l.netCents),
  }));
}

const INVOICE_UNIQUE = { invoice: ["invoiceNo", "sales.dupInvoice"] } as Record<string, [string, string]>;

export async function createSale(payload: SalePayload): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("sales", "create");
    const { d, date, lines } = await validate(payload);
    const ip = await requestIp();
    const t = await db.$transaction(async (tx) => {
      const customerId = await resolveCustomer(tx, d.customer);
      const created = await tx.transaction.create({
        data: {
          storeId: d.storeId,
          invoiceNo: d.invoiceNo,
          date,
          salespersonId: d.salespersonId,
          customerId,
          customerCountry: d.customer.country || null,
          customerCity: d.customer.city || null,
          customerType: d.customer.type || null,
          notes: d.notes || null,
          createdById: u.id,
          ...totalsData(lines),
          items: { create: itemsData(lines) },
        },
        include: { items: true },
      });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "transaction", entityId: created.id, after: created, ip });
      // Stock deduction (only when enabled in Settings and the product is tracked at this store).
      await postSaleMovements(tx, { id: created.id, storeId: created.storeId, date: created.date, userId: u.id }, "sale", lines);
      return created;
    });
    revalidatePath("/sales");
    return { ok: true, id: t.id };
  }, INVOICE_UNIQUE);
}

export async function updateSale(id: string, payload: SalePayload): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("sales", "edit");
    const before = await db.transaction.findUnique({ where: { id }, include: { items: true } });
    if (!before) throw new UserError("common.error");
    await assertStoreAccess(before.storeId);
    if (before.status === "VOID") throw new UserError("sales.isVoid");
    const { d, date, lines } = await validate(payload, { id, productIds: new Set(before.items.map((i) => i.productId)) });
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const customerId = await resolveCustomer(tx, d.customer);
      await tx.transactionItem.deleteMany({ where: { transactionId: id } });
      const after = await tx.transaction.update({
        where: { id },
        data: {
          storeId: d.storeId,
          invoiceNo: d.invoiceNo,
          date,
          salespersonId: d.salespersonId,
          customerId: customerId ?? before.customerId,
          customerCountry: d.customer.country || null,
          customerCity: d.customer.city || null,
          customerType: d.customer.type || null,
          notes: d.notes || null,
          updatedById: u.id,
          ...totalsData(lines),
          items: { create: itemsData(lines) },
        },
        include: { items: true },
      });
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "transaction", entityId: id, before: snapshot(before), after, ip });
      // Stock: reverse what this invoice deducted, then deduct the corrected lines (ledger stays traceable).
      await postSaleMovements(tx, { id, storeId: before.storeId, date: before.date, userId: u.id }, "reverse");
      await postSaleMovements(tx, { id, storeId: after.storeId, date: after.date, userId: u.id }, "sale", lines);
    });
    revalidatePath("/sales");
    revalidatePath(`/sales/${id}`);
    return { ok: true, id };
  }, INVOICE_UNIQUE);
}

/** Void is final and needs sales:approve. The record stays, excluded from every KPI. */
export async function voidSale(id: string, reason: string): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("sales", "approve");
    const r = z.string().trim().min(5, "sales.voidReasonShort").max(300).safeParse(reason);
    if (!r.success) throw new UserError("sales.voidReasonShort", "reason");
    const before = await db.transaction.findUnique({ where: { id } });
    if (!before) throw new UserError("common.error");
    await assertStoreAccess(before.storeId);
    if (before.status === "VOID") throw new UserError("sales.isVoid");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const after = await tx.transaction.update({
        where: { id },
        data: { status: "VOID", voidReason: r.data, voidedAt: new Date(), voidedById: u.id, updatedById: u.id },
      });
      await audit(tx, { userId: u.id, action: "VOID", entity: "transaction", entityId: id, before: { status: before.status }, after: { status: after.status, voidReason: r.data }, ip });
      await postSaleMovements(tx, { id, storeId: before.storeId, date: before.date, userId: u.id }, "reverse");
    });
    revalidatePath("/sales");
    revalidatePath(`/sales/${id}`);
    return { ok: true, id };
  });
}
