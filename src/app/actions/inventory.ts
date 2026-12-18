"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { formObject, optStr, reqDate, reqStr, runAction, UserError, type ActionResult } from "@/lib/action";
import { getSettings } from "@/lib/settings";
import { isoFromDate, todayInTz } from "@/lib/dates";
import { signedQuantity } from "@/lib/ops-rules";

const qty = z.preprocess((v) => Number(v), z.number({ error: "inv.qtyInvalid" }).int("inv.qtyInvalid").min(1, "inv.qtyInvalid").max(100000));

async function notFuture(date: Date) {
  const today = todayInTz((await getSettings())["business.timezone"]);
  if (isoFromDate(date) > today) throw new UserError("traffic.future", "date");
}

/** Receipts, transfers, write-offs and the first opening count. */
export async function recordMovement(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("inventory", "create");
    const d = z
      .object({
        storeId: reqStr(40),
        productId: reqStr(40),
        date: reqDate,
        type: z.enum(["OPENING", "IN", "TRANSFER_IN", "OUT", "TRANSFER_OUT"]),
        quantity: qty,
        reference: optStr(80),
        note: optStr(300),
      })
      .parse(formObject(fd));
    await assertStoreAccess(d.storeId);
    await notFuture(d.date);
    const existing = await db.stockMovement.count({ where: { storeId: d.storeId, productId: d.productId } });
    if (d.type === "OPENING" && existing > 0) throw new UserError("inv.openingExists", "type");
    if (d.type !== "OPENING" && existing === 0) throw new UserError("inv.needOpening", "type");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const m = await tx.stockMovement.create({
        data: { storeId: d.storeId, productId: d.productId, date: d.date, type: d.type, quantity: signedQuantity(d.type, d.quantity), reference: d.reference ?? null, note: d.note ?? null, createdById: u.id },
      });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "stock", entityId: m.id, after: m, ip });
    });
    revalidatePath("/inventory");
    return { ok: true };
  });
}

/** Stock count: posts the difference between counted and system stock as an ADJUSTMENT. */
export async function stockCount(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("inventory", "edit");
    const d = z
      .object({ storeId: reqStr(40), productId: reqStr(40), date: reqDate, counted: z.preprocess((v) => Number(v), z.number().int().min(0, "inv.qtyInvalid").max(100000)), note: optStr(300) })
      .parse(formObject(fd));
    await assertStoreAccess(d.storeId);
    await notFuture(d.date);
    const agg = await db.stockMovement.aggregate({ where: { storeId: d.storeId, productId: d.productId, date: { lte: d.date } }, _sum: { quantity: true }, _count: true });
    if (agg._count === 0) throw new UserError("inv.needOpening", "counted");
    const system = agg._sum.quantity ?? 0;
    const diff = d.counted - system;
    if (diff === 0) return { ok: true }; // count matches, nothing to post
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const m = await tx.stockMovement.create({
        data: { storeId: d.storeId, productId: d.productId, date: d.date, type: "ADJUSTMENT", quantity: diff, reference: "STOCK_COUNT", note: d.note ?? `count ${d.counted} vs system ${system}`, createdById: u.id },
      });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "stock", entityId: m.id, after: { ...m, counted: d.counted, system }, ip });
    });
    revalidatePath("/inventory");
    return { ok: true };
  });
}

export async function savePolicy(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("inventory", "edit");
    const d = z
      .object({
        storeId: reqStr(40),
        productId: reqStr(40),
        minStock: z.preprocess((v) => Number(v), z.number().int().min(0, "inv.qtyInvalid").max(100000)),
        reorderQty: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1, "inv.qtyInvalid").max(100000).nullable()),
      })
      .parse(formObject(fd));
    await assertStoreAccess(d.storeId);
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.stockPolicy.findUnique({ where: { storeId_productId: { storeId: d.storeId, productId: d.productId } } });
      const after = await tx.stockPolicy.upsert({
        where: { storeId_productId: { storeId: d.storeId, productId: d.productId } },
        update: { minStock: d.minStock, reorderQty: d.reorderQty },
        create: d,
      });
      await audit(tx, { userId: u.id, action: before ? "UPDATE" : "CREATE", entity: "stockPolicy", entityId: after.id, before, after, ip });
    });
    revalidatePath("/inventory");
    return { ok: true };
  });
}
