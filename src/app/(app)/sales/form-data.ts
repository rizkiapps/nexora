import "server-only";
import { db } from "@/lib/db";
import { can, getCurrentUser, storeIdFilter } from "@/lib/auth/current";
import { getSettings } from "@/lib/settings";
import { isoFromDate, todayInTz } from "@/lib/dates";
import { countryOptions } from "@/lib/countries";
import { getLocale } from "@/lib/i18n/server";
import type { SaleFormData } from "./SaleForm";

/** Everything the entry form needs, limited to the user's stores. */
export async function getSaleFormData(includeStoreId?: string, includeProductIds: string[] = []): Promise<SaleFormData> {
  const user = await getCurrentUser();
  const settings = await getSettings();
  const storeFilter = await storeIdFilter();
  const stores = await db.store.findMany({
    where: { id: storeFilter, OR: [{ isActive: true }, ...(includeStoreId ? [{ id: includeStoreId }] : [])] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
  const storeIds = stores.map((s) => s.id);
  const [assignments, products] = await Promise.all([
    db.staffStoreAssignment.findMany({
      where: { storeId: { in: storeIds } },
      include: { staff: { select: { fullName: true } } },
    }),
    db.product.findMany({
      where: { OR: [{ status: "ACTIVE" }, { id: { in: includeProductIds } }] },
      include: { category: { select: { name: true } } },
      orderBy: { sku: "asc" },
    }),
  ]);
  return {
    stores,
    assignments: assignments.map((a) => ({
      staffId: a.staffId,
      name: a.staff.fullName,
      storeId: a.storeId,
      start: isoFromDate(a.startDate),
      end: a.endDate ? isoFromDate(a.endDate) : null,
    })),
    products: products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, price: Number(p.unitPrice), category: p.category.name })),
    today: todayInTz(settings["business.timezone"]),
    canCreateStaff: can(user, "staff", "create"),
    countries: countryOptions(await getLocale()),
  };
}
