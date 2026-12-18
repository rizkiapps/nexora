import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { staffWhere } from "@/lib/staff-access";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { toDateInput } from "@/lib/action";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, DemoBadge, EmptyState } from "@/components/ui/States";
import { SearchBox, UrlSelect } from "@/components/ui/SearchBox";
import { StaffActiveToggle, StaffForm, TransferForm } from "./StaffForms";

export const metadata: Metadata = { title: "Staff Directory" };

export default async function StaffPage({ searchParams }: PageProps<"/staff">) {
  const user = await requirePermission("staff", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = sp.status === "inactive" ? false : sp.status === "all" ? undefined : true;
  const storeId = typeof sp.store === "string" && sp.store ? sp.store : undefined;
  const storeFilter = await storeIdFilter();

  const [staff, stores] = await Promise.all([
    db.staff.findMany({
      where: {
        AND: [
          await staffWhere(),
          { isActive: status },
          q ? { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { employeeCode: { contains: q, mode: "insensitive" } }] } : {},
          storeId ? { assignments: { some: { storeId, endDate: null } } } : {},
        ],
      },
      include: { assignments: { where: { endDate: null }, include: { store: true } } },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    db.store.findMany({ where: { isActive: true, id: storeFilter }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
  ]);
  const canCreate = can(user, "staff", "create");
  const canEdit = can(user, "staff", "edit");

  return (
    <>
      <PageHeader
        title={t("staff.title")}
        subtitle={t("staff.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.groupAdmin") }, { label: t("nav.staff") }]}
        actions={canCreate && <StaffForm stores={stores} />}
      />
      {staff.some((s) => s.isDemo) && (
        <p className="mb-3 text-[12px] text-muted">
          <DemoBadge /> {t("common.demoBanner")}
        </p>
      )}
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchBox placeholder={t("common.searchPlaceholder")} />
          <UrlSelect
            param="store"
            label={t("staff.store")}
            options={[{ value: "", label: `${t("staff.store")}: ${t("common.all")}` }, ...stores.map((s) => ({ value: s.id, label: s.name }))]}
          />
          <UrlSelect
            param="status"
            label={t("common.status")}
            options={[
              { value: "", label: t("common.active") },
              { value: "inactive", label: t("common.inactive") },
              { value: "all", label: t("common.all") },
            ]}
          />
          <span className="ml-auto text-[12px] text-muted">
            {t("common.total")}: {staff.length}
          </span>
        </div>
        {staff.length === 0 ? (
          <EmptyState title={q ? t("common.noResults") : t("common.empty")} hint={q ? undefined : t("common.emptyHint")} search={!!q} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("staff.code")}</th>
                  <th>{t("staff.fullName")}</th>
                  <th>{t("staff.position")}</th>
                  <th>{t("staff.currentStore")}</th>
                  <th>{t("staff.joinDate")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => {
                  const cur = s.assignments[0];
                  return (
                    <tr key={s.id}>
                      <td className="font-mono text-[12.5px] text-muted">{s.employeeCode}</td>
                      <td>
                        <Link href={`/staff/${s.id}`} className="font-semibold hover:text-sapphire hover:underline">
                          {s.fullName}
                        </Link>{" "}
                        {s.isDemo && <DemoBadge />}
                      </td>
                      <td>{s.position ?? "—"}</td>
                      <td>{cur ? cur.store.name : <span className="text-faint">{t("staff.noStore")}</span>}</td>
                      <td>{s.joinDate ? fmtDate(locale, s.joinDate) : <span className="text-faint">—</span>}</td>
                      <td>
                        <ActiveBadge active={s.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
                      </td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          {canEdit && (
                            <>
                              <StaffForm
                                stores={stores}
                                staff={{
                                  id: s.id,
                                  fullName: s.fullName,
                                  employeeCode: s.employeeCode,
                                  position: s.position ?? "",
                                  phone: s.phone ?? "",
                                  email: s.email ?? "",
                                  joinDate: toDateInput(s.joinDate),
                                }}
                              />
                              {s.isActive && <TransferForm staffId={s.id} stores={stores} currentStoreId={cur?.storeId} />}
                              <StaffActiveToggle id={s.id} active={s.isActive} />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
