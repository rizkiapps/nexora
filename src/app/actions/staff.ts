"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { assertStaffAccess } from "@/lib/staff-access";
import { requestIp } from "@/lib/auth/session";
import { optDate, optStr, reqDate, reqStr, runAction, UserError, formObject, todayUTC, type ActionResult } from "@/lib/action";
import { planTransfer } from "@/lib/staff-rules";

const StaffSchema = z.object({
  fullName: reqStr(120),
  employeeCode: optStr(30).refine((v) => !v || /^[A-Za-z0-9_-]+$/.test(v), "staff.dupCode"),
  position: optStr(80),
  phone: optStr(40),
  email: optStr(120).refine((v) => !v || z.email().safeParse(v).success, "common.error"),
  joinDate: optDate,
});

async function nextEmployeeCode(tx: Pick<typeof db, "staff">) {
  const rows = await tx.staff.findMany({ where: { employeeCode: { startsWith: "EMP" } }, select: { employeeCode: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(r.employeeCode.slice(3)) || 0), 0);
  return `EMP${String(max + 1).padStart(4, "0")}`;
}

export async function createStaff(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("staff", "create");
      const obj = formObject(fd);
      const d = StaffSchema.extend({ storeId: optStr(40), startDate: optDate }).parse(obj);
      if (d.storeId) await assertStoreAccess(d.storeId);
      const ip = await requestIp();
      const staff = await db.$transaction(async (tx) => {
        const s = await tx.staff.create({
          data: {
            fullName: d.fullName,
            employeeCode: d.employeeCode?.toUpperCase() ?? (await nextEmployeeCode(tx)),
            position: d.position,
            phone: d.phone,
            email: d.email,
            joinDate: d.joinDate,
          },
        });
        let assignment = null;
        if (d.storeId) {
          const store = await tx.store.findUniqueOrThrow({ where: { id: d.storeId } });
          if (!store.isActive) throw new UserError("common.error", "storeId");
          assignment = await tx.staffStoreAssignment.create({
            data: { staffId: s.id, storeId: d.storeId, startDate: d.startDate ?? d.joinDate ?? todayUTC() },
          });
        }
        await audit(tx, { userId: u.id, action: "CREATE", entity: "staff", entityId: s.id, after: { ...s, assignment }, ip });
        return s;
      });
      revalidatePath("/staff");
      return { ok: true, id: staff.id };
    },
    { employee_code: ["employeeCode", "staff.dupCode"], employeeCode: ["employeeCode", "staff.dupCode"] },
  );
}

/** Edit profile fields only; the store is changed through transferStaff so history is kept. */
export async function updateStaff(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("staff", "edit");
      await assertStaffAccess(id);
      const d = StaffSchema.parse(formObject(fd));
      const ip = await requestIp();
      await db.$transaction(async (tx) => {
        const before = await tx.staff.findUniqueOrThrow({ where: { id } });
        const after = await tx.staff.update({
          where: { id },
          data: {
            fullName: d.fullName,
            employeeCode: d.employeeCode?.toUpperCase() ?? before.employeeCode,
            position: d.position ?? null,
            phone: d.phone ?? null,
            email: d.email ?? null,
            joinDate: d.joinDate ?? null,
          },
        });
        await audit(tx, { userId: u.id, action: "UPDATE", entity: "staff", entityId: id, before, after, ip });
      });
      revalidatePath("/staff");
      revalidatePath(`/staff/${id}`);
      return { ok: true, id };
    },
    { employee_code: ["employeeCode", "staff.dupCode"], employeeCode: ["employeeCode", "staff.dupCode"] },
  );
}

/**
 * Transfer: close the open assignment the day before `effectiveDate` and open a new one.
 * Past assignments are never rewritten, so historical sales stay with the original store.
 */
export async function transferStaff(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("staff", "edit");
    await assertStaffAccess(id);
    const d = z.object({ storeId: reqStr(40), effectiveDate: reqDate, note: optStr(300) }).parse(formObject(fd));
    await assertStoreAccess(d.storeId);
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const staff = await tx.staff.findUniqueOrThrow({ where: { id } });
      if (!staff.isActive) throw new UserError("common.error");
      const store = await tx.store.findUniqueOrThrow({ where: { id: d.storeId } });
      if (!store.isActive) throw new UserError("common.error", "storeId");
      const open = await tx.staffStoreAssignment.findFirst({ where: { staffId: id, endDate: null } });

      const plan = planTransfer(open, d.storeId, d.effectiveDate);
      if (!plan.ok) throw new UserError(plan.error, plan.field);

      if (open && plan.closeOpenAt) {
        await tx.staffStoreAssignment.update({ where: { id: open.id }, data: { endDate: plan.closeOpenAt } });
      }
      const created = await tx.staffStoreAssignment.create({
        data: { staffId: id, storeId: d.storeId, startDate: d.effectiveDate, note: d.note },
      });
      await audit(tx, {
        userId: u.id,
        action: "TRANSFER",
        entity: "staff",
        entityId: id,
        before: open,
        after: created,
        ip,
      });
    });
    revalidatePath("/staff");
    revalidatePath(`/staff/${id}`);
    return { ok: true, id };
  });
}

/** Deactivation closes the open assignment (end = today) so history shows where they last worked. */
export async function setStaffActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("staff", "edit");
    await assertStaffAccess(id);
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.staff.findUniqueOrThrow({ where: { id } });
      if (!active) {
        const open = await tx.staffStoreAssignment.findFirst({ where: { staffId: id, endDate: null } });
        if (open) {
          const today = todayUTC();
          await tx.staffStoreAssignment.update({
            where: { id: open.id },
            data: { endDate: today < open.startDate ? open.startDate : today },
          });
        }
      }
      const after = await tx.staff.update({ where: { id }, data: { isActive: active } });
      await audit(tx, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "staff", entityId: id, before, after, ip });
    });
    revalidatePath("/staff");
    revalidatePath(`/staff/${id}`);
    return { ok: true, id };
  });
}
