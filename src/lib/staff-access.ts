import "server-only";
import { db } from "@/lib/db";
import { getAccessibleStoreIds } from "@/lib/auth/current";
import { UserError } from "@/lib/action";

/**
 * Staff visible to the current user: any assignment (current or past) in an
 * accessible store, or never assigned yet.
 */
export async function staffWhere() {
  const ids = await getAccessibleStoreIds();
  if (ids === "ALL") return {};
  return { OR: [{ assignments: { some: { storeId: { in: ids } } } }, { assignments: { none: {} } }] };
}

export async function assertStaffAccess(staffId: string) {
  const ids = await getAccessibleStoreIds();
  if (ids === "ALL") return;
  const n = await db.staffStoreAssignment.count({ where: { staffId } });
  if (n === 0) return;
  const ok = await db.staffStoreAssignment.count({ where: { staffId, storeId: { in: ids } } });
  if (!ok) throw new UserError("common.forbidden");
}
