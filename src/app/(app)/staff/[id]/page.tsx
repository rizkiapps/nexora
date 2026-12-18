import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { staffWhere } from "@/lib/staff-access";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, DemoBadge } from "@/components/ui/States";
import { TransferForm } from "../StaffForms";

export default async function StaffProfilePage({ params }: PageProps<"/staff/[id]">) {
  const user = await requirePermission("staff", "view");
  const { id } = await params;
  const { t, locale } = await getT();

  const staff = await db.staff.findFirst({
    where: { AND: [{ id }, await staffWhere()] },
    include: { assignments: { include: { store: true }, orderBy: { startDate: "desc" } } },
  });
  if (!staff) notFound();
  const stores = await db.store.findMany({
    where: { isActive: true, id: await storeIdFilter() },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
  const cur = staff.assignments.find((a) => a.endDate === null);

  const info: [string, React.ReactNode][] = [
    [t("staff.code"), <span key="c" className="font-mono">{staff.employeeCode}</span>],
    [t("staff.position"), staff.position ?? "—"],
    [t("staff.currentStore"), cur ? cur.store.name : t("staff.noStore")],
    [t("staff.joinDate"), staff.joinDate ? fmtDate(locale, staff.joinDate) : "—"],
    [t("staff.phone"), staff.phone ?? "—"],
    [t("staff.email"), staff.email ?? "—"],
    [t("common.status"), <ActiveBadge key="s" active={staff.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />],
  ];

  return (
    <>
      <PageHeader
        title={staff.fullName}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.staff"), href: "/staff" }, { label: staff.fullName }]}
        actions={
          <>
            {staff.isDemo && <DemoBadge />}
            {can(user, "staff", "edit") && staff.isActive && <TransferForm staffId={staff.id} stores={stores} currentStoreId={cur?.storeId} />}
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <div className="panel p-5">
          <dl className="space-y-3 text-[13.5px]">
            {info.map(([k, v]) => (
              <div key={k}>
                <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{k}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="panel overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-[13px] font-semibold">{t("staff.assignmentHistory")}</div>
          {staff.assignments.length === 0 ? (
            <p className="p-5 text-[13px] text-muted">{t("staff.noStore")}</p>
          ) : (
            <ol className="relative m-5 border-l border-line-strong pl-5">
              {staff.assignments.map((a) => (
                <li key={a.id} className="mb-5 last:mb-0">
                  <span className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ${a.endDate ? "bg-silver" : "bg-gold"}`} />
                  <Link href={`/stores/${a.store.id}`} className="font-semibold hover:text-sapphire hover:underline">
                    {a.store.name}
                  </Link>
                  <div className="text-[12.5px] text-muted">
                    {fmtDate(locale, a.startDate)} — {a.endDate ? fmtDate(locale, a.endDate) : <span className="text-pos">{t("staff.present")}</span>}
                  </div>
                  {a.note && <div className="mt-1 text-[12.5px]">{a.note}</div>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </>
  );
}
