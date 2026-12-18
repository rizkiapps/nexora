import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { toDateInput } from "@/lib/action";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, DemoBadge, EmptyState } from "@/components/ui/States";
import { SearchBox, UrlSelect } from "@/components/ui/SearchBox";
import { StoreForm } from "./StoreForm";
import { StoreActiveToggle } from "./StoreActiveToggle";

export const metadata: Metadata = { title: "Store Management" };

export default async function StoresPage({ searchParams }: PageProps<"/stores">) {
  const user = await requirePermission("store", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = sp.status === "inactive" ? false : sp.status === "all" ? undefined : true;

  const [stores, regions] = await Promise.all([
    db.store.findMany({
      where: {
        id: await storeIdFilter(),
        isActive: status,
        ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] } : {}),
      },
      include: { region: true, _count: { select: { assignments: { where: { endDate: null } } } } },
      orderBy: [{ isActive: "desc" }, { code: "asc" }],
    }),
    db.region.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const hasDemo = stores.some((s) => s.isDemo);
  const canCreate = can(user, "store", "create");
  const canEdit = can(user, "store", "edit");
  const canToggle = can(user, "store", "delete");

  return (
    <>
      <PageHeader
        title={t("store.title")}
        subtitle={t("store.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.groupAdmin") }, { label: t("nav.stores") }]}
        actions={canCreate && <StoreForm regions={regions} />}
      />
      {hasDemo && <p className="mb-3 text-[12px] text-muted"><DemoBadge /> {t("common.demoBanner")}</p>}
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchBox placeholder={t("common.searchPlaceholder")} />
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
            {t("common.total")}: {stores.length}
          </span>
        </div>
        {stores.length === 0 ? (
          <EmptyState title={q ? t("common.noResults") : t("common.empty")} hint={q ? undefined : t("common.emptyHint")} search={!!q} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("common.code")}</th>
                  <th>{t("store.name")}</th>
                  <th>{t("store.region")}</th>
                  <th>{t("store.city")}</th>
                  <th>{t("store.openingDate")}</th>
                  <th className="num">{t("store.staffCount")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {stores.map((s) => (
                  <tr key={s.id}>
                    <td className="font-mono text-[12.5px] text-muted">{s.code}</td>
                    <td>
                      <Link href={`/stores/${s.id}`} className="font-semibold hover:text-sapphire hover:underline">
                        {s.name}
                      </Link>{" "}
                      {s.isDemo && <DemoBadge />}
                    </td>
                    <td>{s.region?.name ?? <span className="text-faint">—</span>}</td>
                    <td>{s.city ?? <span className="text-faint">—</span>}</td>
                    <td>{s.openingDate ? fmtDate(locale, s.openingDate) : <span className="text-faint">{t("common.notSet")}</span>}</td>
                    <td className="num">{s._count.assignments}</td>
                    <td>
                      <ActiveBadge active={s.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {canEdit && (
                          <StoreForm
                            regions={regions}
                            store={{
                              id: s.id,
                              name: s.name,
                              code: s.code,
                              regionId: s.regionId ?? "",
                              city: s.city ?? "",
                              address: s.address ?? "",
                              phone: s.phone ?? "",
                              openingDate: toDateInput(s.openingDate),
                              closingDate: toDateInput(s.closingDate),
                            }}
                          />
                        )}
                        {canToggle && <StoreActiveToggle id={s.id} active={s.isActive} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
