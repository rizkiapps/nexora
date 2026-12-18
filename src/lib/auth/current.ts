import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import type { Action, PermissionCode, Resource, RoleCode, StoreScope } from "@/lib/permissions";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  roleCode: RoleCode;
  roleLevel: number;
  roleNameId: string;
  roleNameEn: string;
  scope: StoreScope;
  permissions: Set<PermissionCode>;
  locale: "id" | "en";
  theme: "LIGHT" | "DARK" | "SYSTEM";
  wallpaper: string;
  hasCustomWallpaper: boolean;
};

/** Current user for this request (deduplicated per render with React cache). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const s = await readSession();
  if (!s) return null;
  const u = s.user;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    roleCode: u.role.code as RoleCode,
    roleLevel: u.role.level,
    roleNameId: u.role.nameId,
    roleNameEn: u.role.nameEn,
    scope: u.role.scope,
    permissions: new Set(u.role.permissions.map((rp) => `${rp.permission.resource}:${rp.permission.action}` as PermissionCode)),
    locale: u.locale === "en" ? "en" : "id",
    theme: u.theme,
    wallpaper: u.wallpaper,
    hasCustomWallpaper: !!u.wallpaperData,
  };
});

export async function requireUser() {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

export function can(u: CurrentUser | null, resource: Resource, action: Action) {
  return !!u && u.permissions.has(`${resource}:${action}`);
}

export class ForbiddenError extends Error {
  constructor(public code: PermissionCode) {
    super(`Forbidden: missing permission ${code}`);
  }
}

/** For pages: redirect to login if signed out, show 403 page if missing the permission. */
export async function requirePermission(resource: Resource, action: Action) {
  const u = await requireUser();
  if (!can(u, resource, action)) redirect(`/forbidden?need=${resource}:${action}`);
  return u;
}

/** For Server Functions: throw instead of redirecting so the caller can return an error. */
export async function assertPermission(resource: Resource, action: Action) {
  const u = await getCurrentUser();
  if (!u) throw new ForbiddenError(`${resource}:${action}`);
  if (!can(u, resource, action)) throw new ForbiddenError(`${resource}:${action}`);
  return u;
}

/**
 * IDs of the stores the user may see, or "ALL".
 * Every store-scoped query must filter with this (see storeWhere()).
 */
export const getAccessibleStoreIds = cache(async (): Promise<string[] | "ALL"> => {
  const u = await getCurrentUser();
  if (!u) return [];
  if (u.scope === "ALL") return "ALL";
  if (u.scope === "REGION") {
    const rows = await db.store.findMany({
      where: { region: { users: { some: { userId: u.id } } } },
      select: { id: true },
    });
    const direct = await db.userStoreAccess.findMany({ where: { userId: u.id }, select: { storeId: true } });
    return [...new Set([...rows.map((r) => r.id), ...direct.map((d) => d.storeId)])];
  }
  const rows = await db.userStoreAccess.findMany({ where: { userId: u.id }, select: { storeId: true } });
  return rows.map((r) => r.storeId);
});

/** Prisma `where` fragment restricting a store id column to the accessible stores. */
export async function storeIdFilter(): Promise<{ in: string[] } | undefined> {
  const ids = await getAccessibleStoreIds();
  return ids === "ALL" ? undefined : { in: ids };
}

export async function assertStoreAccess(storeId: string) {
  const ids = await getAccessibleStoreIds();
  if (ids !== "ALL" && !ids.includes(storeId)) throw new ForbiddenError("store:view");
}
