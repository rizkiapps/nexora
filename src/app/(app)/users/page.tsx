import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission } from "@/lib/auth/current";
import { canManageRole } from "@/lib/user-rules";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, EmptyState } from "@/components/ui/States";
import { SearchBox } from "@/components/ui/SearchBox";
import { UserActiveToggle, UserForm } from "./UserForm";

export const metadata: Metadata = { title: "User Management" };

export default async function UsersPage({ searchParams }: PageProps<"/users">) {
  const me = await requirePermission("user", "view");
  const { t, locale } = await getT();
  const q = (await searchParams).q;
  const query = typeof q === "string" ? q.trim() : "";

  const [users, roles, stores, regions, staff] = await Promise.all([
    db.user.findMany({
      where: query ? { OR: [{ name: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] } : {},
      include: { role: true, storeAccess: { include: { store: true } }, regionAccess: { include: { region: true } }, staff: true },
      orderBy: [{ isActive: "desc" }, { role: { level: "desc" } }, { name: "asc" }],
    }),
    db.role.findMany({ orderBy: { level: "desc" } }),
    db.store.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.region.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.staff.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
  ]);

  const roleName = (r: { nameId: string; nameEn: string }) => (locale === "en" ? r.nameEn : r.nameId);
  const assignable = roles.filter((r) => canManageRole(me, r)).map((r) => ({ id: r.id, name: roleName(r), scope: r.scope }));
  const staffOpts = staff.map((s) => ({ id: s.id, name: s.fullName }));
  const canCreate = can(me, "user", "create");
  const canEdit = can(me, "user", "edit");

  return (
    <>
      <PageHeader
        title={t("user.title")}
        subtitle={t("user.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.groupAdmin") }, { label: t("nav.users") }]}
        actions={canCreate && <UserForm roles={assignable} stores={stores} regions={regions} staff={staffOpts} />}
      />
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchBox placeholder={t("common.searchPlaceholder")} />
          <span className="ml-auto text-[12px] text-muted">
            {t("common.total")}: {users.length}
          </span>
        </div>
        {users.length === 0 ? (
          <EmptyState title={t("common.noResults")} search />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("common.name")}</th>
                  <th>Email</th>
                  <th>{t("user.role")}</th>
                  <th>{t("user.stores")}</th>
                  <th>{t("user.lastLogin")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const manageable = u.id === me.id || canManageRole(me, u.role);
                  const access =
                    u.role.scope === "ALL"
                      ? t("user.allStores")
                      : [...u.regionAccess.map((r) => r.region.name), ...u.storeAccess.map((s) => s.store.name)].join(", ") || "—";
                  return (
                    <tr key={u.id}>
                      <td className="font-semibold">
                        {u.name}
                        {u.staff && <div className="text-[11.5px] font-normal text-muted">{u.staff.fullName}</div>}
                      </td>
                      <td className="text-muted">{u.email}</td>
                      <td>
                        <span className="badge badge-gold">{roleName(u.role)}</span>
                      </td>
                      <td className="wrap max-w-[18rem] text-[12.5px] text-muted">{access}</td>
                      <td className="text-[12.5px]">{u.lastLoginAt ? fmtDate(locale, u.lastLoginAt, true) : <span className="text-faint">{t("user.never")}</span>}</td>
                      <td>
                        <ActiveBadge active={u.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
                      </td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          {canEdit && manageable && (
                            <UserForm
                              roles={u.id === me.id ? [{ id: u.role.id, name: roleName(u.role), scope: u.role.scope }] : assignable}
                              stores={stores}
                              regions={regions}
                              staff={staffOpts}
                              user={{
                                id: u.id,
                                name: u.name,
                                email: u.email,
                                roleId: u.roleId,
                                staffId: u.staffId ?? "",
                                storeIds: u.storeAccess.map((s) => s.storeId),
                                regionIds: u.regionAccess.map((r) => r.regionId),
                              }}
                            />
                          )}
                          {canEdit && manageable && u.id !== me.id && <UserActiveToggle id={u.id} active={u.isActive} />}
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
