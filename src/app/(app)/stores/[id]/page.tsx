import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAccessibleStoreIds, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, DemoBadge, EmptyState } from "@/components/ui/States";

export default async function StoreProfilePage({ params }: PageProps<"/stores/[id]">) {
  await requirePermission("store", "view");
  const { id } = await params;
  const ids = await getAccessibleStoreIds();
  if (ids !== "ALL" && !ids.includes(id)) notFound();
  const { t, locale } = await getT();

  const store = await db.store.findUnique({
    where: { id },
    include: {
      region: true,
      assignments: { include: { staff: true }, orderBy: [{ endDate: { sort: "desc", nulls: "first" } }, { startDate: "desc" }] },
    },
  });
  if (!store) notFound();
  const current = store.assignments.filter((a) => a.endDate === null);
  const past = store.assignments.filter((a) => a.endDate !== null);

  const info: [string, React.ReactNode][] = [
    [t("store.code"), <span key="c" className="font-mono">{store.code}</span>],
    [t("store.region"), store.region?.name ?? "—"],
    [t("store.city"), store.city ?? "—"],
    [t("store.address"), store.address ?? "—"],
    [t("store.phone"), store.phone ?? "—"],
    [t("store.openingDate"), store.openingDate ? fmtDate(locale, store.openingDate) : t("common.notSet")],
    [t("store.closingDate"), store.closingDate ? fmtDate(locale, store.closingDate) : "—"],
    [t("common.status"), <ActiveBadge key="s" active={store.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />],
  ];

  return (
    <>
      <PageHeader
        title={store.name}
        subtitle={t("store.profile")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.stores"), href: "/stores" }, { label: store.name }]}
        actions={store.isDemo ? <DemoBadge /> : undefined}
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
        <div className="space-y-5">
          <AssignmentTable title={t("store.currentStaff")} rows={current} t={t} locale={locale} />
          {past.length > 0 && <AssignmentTable title={t("staff.assignmentHistory")} rows={past} t={t} locale={locale} />}
        </div>
      </div>
    </>
  );
}

function AssignmentTable({
  title,
  rows,
  t,
  locale,
}: {
  title: string;
  rows: { id: string; startDate: Date; endDate: Date | null; staff: { id: string; fullName: string; employeeCode: string; position: string | null; isDemo: boolean } }[];
  t: Awaited<ReturnType<typeof getT>>["t"];
  locale: "id" | "en";
}) {
  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-line px-5 py-3 text-[13px] font-semibold">{title}</div>
      {rows.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t("staff.code")}</th>
                <th>{t("staff.fullName")}</th>
                <th>{t("staff.position")}</th>
                <th>{t("staff.from")}</th>
                <th>{t("staff.to")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-[12.5px] text-muted">{a.staff.employeeCode}</td>
                  <td>
                    <Link href={`/staff/${a.staff.id}`} className="font-semibold hover:text-sapphire hover:underline">
                      {a.staff.fullName}
                    </Link>{" "}
                    {a.staff.isDemo && <DemoBadge />}
                  </td>
                  <td>{a.staff.position ?? "—"}</td>
                  <td>{fmtDate(locale, a.startDate)}</td>
                  <td>{a.endDate ? fmtDate(locale, a.endDate) : <span className="text-pos">{t("staff.present")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
