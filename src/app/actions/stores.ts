"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { optDate, optStr, reqStr, runAction, UserError, formObject, type ActionResult } from "@/lib/action";

const StoreSchema = z.object({
  name: reqStr(120),
  code: optStr(20).refine((v) => !v || /^[A-Za-z0-9_-]+$/.test(v), "store.dupCode"),
  regionId: optStr(40),
  newRegion: optStr(80),
  city: optStr(80),
  address: optStr(300),
  phone: optStr(40),
  openingDate: optDate,
  closingDate: optDate,
});

async function nextStoreCode(tx: Pick<typeof db, "store">) {
  const rows = await tx.store.findMany({ where: { code: { startsWith: "ST" } }, select: { code: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(r.code.slice(2)) || 0), 0);
  return `ST${String(max + 1).padStart(2, "0")}`;
}

async function resolveRegion(regionId?: string, newRegion?: string) {
  if (newRegion) {
    const r = await db.region.upsert({ where: { name: newRegion }, update: {}, create: { name: newRegion } });
    return r.id;
  }
  return regionId || null;
}

export async function createStore(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("store", "create");
      const d = StoreSchema.parse(formObject(fd));
      if (d.closingDate && d.openingDate && d.closingDate < d.openingDate) throw new UserError("common.error", "closingDate");
      const regionId = await resolveRegion(d.regionId, d.newRegion);
      const ip = await requestIp();
      const store = await db.$transaction(async (tx) => {
        const s = await tx.store.create({
          data: {
            name: d.name,
            code: d.code?.toUpperCase() ?? (await nextStoreCode(tx)),
            regionId,
            city: d.city,
            address: d.address,
            phone: d.phone,
            openingDate: d.openingDate,
            closingDate: d.closingDate,
          },
        });
        // Store-scoped creators get access to the store they created.
        if (u.scope === "ASSIGNED") await tx.userStoreAccess.create({ data: { userId: u.id, storeId: s.id } });
        await audit(tx, { userId: u.id, action: "CREATE", entity: "store", entityId: s.id, after: s, ip });
        return s;
      });
      revalidatePath("/stores");
      return { ok: true, id: store.id };
    },
    { code: ["code", "store.dupCode"] },
  );
}

export async function updateStore(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("store", "edit");
      await assertStoreAccess(id);
      const d = StoreSchema.parse(formObject(fd));
      if (d.closingDate && d.openingDate && d.closingDate < d.openingDate) throw new UserError("common.error", "closingDate");
      const regionId = await resolveRegion(d.regionId, d.newRegion);
      const ip = await requestIp();
      await db.$transaction(async (tx) => {
        const before = await tx.store.findUniqueOrThrow({ where: { id } });
        const after = await tx.store.update({
          where: { id },
          data: {
            name: d.name,
            code: d.code?.toUpperCase() ?? before.code,
            regionId,
            city: d.city ?? null,
            address: d.address ?? null,
            phone: d.phone ?? null,
            openingDate: d.openingDate ?? null,
            closingDate: d.closingDate ?? null,
          },
        });
        await audit(tx, { userId: u.id, action: "UPDATE", entity: "store", entityId: id, before, after, ip });
      });
      revalidatePath("/stores");
      revalidatePath(`/stores/${id}`);
      return { ok: true, id };
    },
    { code: ["code", "store.dupCode"] },
  );
}

/** Deactivation is a sensitive action: requires store:delete (Super Admin / Management by default). Nothing is deleted. */
export async function setStoreActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("store", "delete");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.store.findUniqueOrThrow({ where: { id } });
      const after = await tx.store.update({ where: { id }, data: { isActive: active } });
      await audit(tx, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "store", entityId: id, before, after, ip });
    });
    revalidatePath("/stores");
    revalidatePath(`/stores/${id}`);
    return { ok: true, id };
  });
}
