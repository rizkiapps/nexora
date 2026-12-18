"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { runAction, UserError, formObject, type ActionResult } from "@/lib/action";
import { parsePrice } from "@/lib/money";
import { isYearMonth } from "@/lib/dates";

const Schema = z
  .object({
    storeId: z.string().min(1, "common.required"),
    month: z.string().refine(isYearMonth, "common.required"),
    metric: z.enum(["NET_SALES", "UPT", "ATV", "SCR"]),
    scope: z.enum(["STORE", "CATEGORY", "STAFF"]),
    categoryId: z.string().optional(),
    staffId: z.string().optional(),
    value: z.preprocess((v) => parsePrice(String(v ?? "")), z.number({ error: "target.valueInvalid" }).gt(0, "target.valueInvalid")),
  })
  .superRefine((d, ctx) => {
    if (d.scope === "CATEGORY" && !d.categoryId) ctx.addIssue({ code: "custom", path: ["categoryId"], message: "common.required" });
    if (d.scope === "STAFF" && !d.staffId) ctx.addIssue({ code: "custom", path: ["staffId"], message: "common.required" });
    if (d.metric === "SCR" && d.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "target.valueInvalid" });
  });

function normalize(d: z.infer<typeof Schema>) {
  return {
    storeId: d.storeId,
    month: new Date(`${d.month}-01T00:00:00Z`),
    metric: d.metric,
    scope: d.scope,
    categoryId: d.scope === "CATEGORY" ? d.categoryId! : null,
    staffId: d.scope === "STAFF" ? d.staffId! : null,
    value: d.value.toFixed(4),
  };
}

async function findDuplicate(n: ReturnType<typeof normalize>, exceptId?: string) {
  return db.salesTarget.findFirst({
    where: { storeId: n.storeId, month: n.month, metric: n.metric, scope: n.scope, categoryId: n.categoryId, staffId: n.staffId, NOT: exceptId ? { id: exceptId } : undefined },
    select: { id: true },
  });
}

const UNIQUE = { sales_targets_unique_key: ["metric", "target.dup"], store_id: ["metric", "target.dup"] } as Record<string, [string, string]>;

export async function createTarget(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("target", "create");
    const n = normalize(Schema.parse(formObject(fd)));
    await assertStoreAccess(n.storeId);
    if (await findDuplicate(n)) throw new UserError("target.dup", "metric");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const tg = await tx.salesTarget.create({ data: { ...n, createdById: u.id } });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "target", entityId: tg.id, after: tg, ip });
    });
    revalidatePath("/sales/targets");
    return { ok: true };
  }, UNIQUE);
}

export async function updateTarget(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("target", "edit");
    const before = await db.salesTarget.findUniqueOrThrow({ where: { id } });
    await assertStoreAccess(before.storeId);
    const n = normalize(Schema.parse(formObject(fd)));
    await assertStoreAccess(n.storeId);
    if (await findDuplicate(n, id)) throw new UserError("target.dup", "metric");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const after = await tx.salesTarget.update({ where: { id }, data: n });
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "target", entityId: id, before, after, ip });
    });
    revalidatePath("/sales/targets");
    return { ok: true };
  }, UNIQUE);
}

/** Targets are configuration, not history: they may be deleted (needs target:delete), and the deletion is audited. */
export async function deleteTarget(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("target", "delete");
    const before = await db.salesTarget.findUniqueOrThrow({ where: { id } });
    await assertStoreAccess(before.storeId);
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      await tx.salesTarget.delete({ where: { id } });
      await audit(tx, { userId: u.id, action: "DELETE", entity: "target", entityId: id, before, ip });
    });
    revalidatePath("/sales/targets");
    return { ok: true };
  });
}
