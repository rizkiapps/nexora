"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { hashPassword, passwordProblems } from "@/lib/auth/password";
import { optStr, reqStr, runAction, UserError, type ActionResult } from "@/lib/action";
import { canManageRole } from "@/lib/user-rules";

const ids = (fd: FormData, key: string) => fd.getAll(key).map(String).filter(Boolean);

const UserSchema = z.object({
  name: reqStr(120),
  email: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.email("common.required").max(160)),
  roleId: reqStr(40),
  password: optStr(200),
  staffId: optStr(40),
});

/** Never let a user grant a role at or above their own level (Super Admin may manage everyone). */
async function checkRole(actor: { roleCode: string; roleLevel: number }, roleId: string) {
  const role = await db.role.findUnique({ where: { id: roleId } });
  if (!role) throw new UserError("common.required", "roleId");
  if (!canManageRole(actor, role)) throw new UserError("user.levelTooHigh", "roleId");
  return role;
}

function sanitize<T extends { passwordHash?: string; wallpaperData?: string | null }>(u: T) {
  const rest: Omit<T, "passwordHash" | "wallpaperData"> & Partial<T> = { ...u };
  delete rest.passwordHash;
  delete rest.wallpaperData;
  return rest;
}

export async function createUser(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const actor = await assertPermission("user", "create");
      const d = UserSchema.parse(Object.fromEntries(fd));
      await checkRole(actor, d.roleId);
      if (!d.password || passwordProblems(d.password).length) throw new UserError("user.pwWeak", "password");
      const storeIds = ids(fd, "storeIds");
      const regionIds = ids(fd, "regionIds");
      const ip = await requestIp();
      const user = await db.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            name: d.name,
            email: d.email,
            roleId: d.roleId,
            staffId: d.staffId ?? null,
            passwordHash: await hashPassword(d.password!),
            storeAccess: { create: storeIds.map((storeId) => ({ storeId })) },
            regionAccess: { create: regionIds.map((regionId) => ({ regionId })) },
          },
        });
        await audit(tx, { userId: actor.id, action: "CREATE", entity: "user", entityId: u.id, after: { ...sanitize(u), storeIds, regionIds }, ip });
        return u;
      });
      revalidatePath("/users");
      return { ok: true, id: user.id };
    },
    { email: ["email", "user.dupEmail"], staff_id: ["staffId", "common.error"] },
  );
}

export async function updateUser(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const actor = await assertPermission("user", "edit");
      const d = UserSchema.parse(Object.fromEntries(fd));
      const existing = await db.user.findUniqueOrThrow({ where: { id }, include: { role: true, storeAccess: true, regionAccess: true } });
      // The target's current role must also be manageable (can't edit someone senior).
      if (actor.id !== id && !canManageRole(actor, existing.role)) throw new UserError("user.levelTooHigh");
      // Changing one's own role is never allowed (prevents self-escalation and lock-out).
      if (actor.id === id && d.roleId !== existing.roleId) throw new UserError("user.levelTooHigh", "roleId");
      if (d.roleId !== existing.roleId) await checkRole(actor, d.roleId);
      if (d.password && passwordProblems(d.password).length) throw new UserError("user.pwWeak", "password");
      const storeIds = ids(fd, "storeIds");
      const regionIds = ids(fd, "regionIds");
      const ip = await requestIp();
      await db.$transaction(async (tx) => {
        await tx.userStoreAccess.deleteMany({ where: { userId: id } });
        await tx.userRegionAccess.deleteMany({ where: { userId: id } });
        const after = await tx.user.update({
          where: { id },
          data: {
            name: d.name,
            email: d.email,
            roleId: d.roleId,
            staffId: d.staffId ?? null,
            ...(d.password ? { passwordHash: await hashPassword(d.password) } : {}),
            storeAccess: { create: storeIds.map((storeId) => ({ storeId })) },
            regionAccess: { create: regionIds.map((regionId) => ({ regionId })) },
          },
        });
        // A password reset or role change signs the user out everywhere.
        if (d.password || d.roleId !== existing.roleId) await tx.session.deleteMany({ where: { userId: id } });
        await audit(tx, {
          userId: actor.id,
          action: "UPDATE",
          entity: "user",
          entityId: id,
          before: { ...sanitize(existing), storeIds: existing.storeAccess.map((s) => s.storeId), regionIds: existing.regionAccess.map((r) => r.regionId) },
          after: { ...sanitize(after), storeIds, regionIds, passwordChanged: !!d.password },
          ip,
        });
      });
      revalidatePath("/users");
      return { ok: true, id };
    },
    { email: ["email", "user.dupEmail"], staff_id: ["staffId", "common.error"] },
  );
}

export async function setUserActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await assertPermission("user", "edit");
    if (actor.id === id) throw new UserError("user.cannotSelf");
    const target = await db.user.findUniqueOrThrow({ where: { id }, include: { role: true } });
    if (!canManageRole(actor, target.role)) throw new UserError("user.levelTooHigh");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { isActive: active } });
      if (!active) await tx.session.deleteMany({ where: { userId: id } });
      await audit(tx, { userId: actor.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "user", entityId: id, before: { isActive: target.isActive }, after: { isActive: active }, ip });
    });
    revalidatePath("/users");
    return { ok: true, id };
  });
}
