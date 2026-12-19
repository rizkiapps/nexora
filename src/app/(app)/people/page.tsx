import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { staffWhere } from "@/lib/staff-access";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { GAP_BELOW } from "@/lib/ops-rules";
import { PageHeader } from "@/components/ui/PageHeader";
import { DemoBadge, EmptyState } from "@/components/ui/States";
import { SearchBox, UrlSelect } from "@/components/ui/SearchBox";
import { ExportButtons } from "@/components/analytics/ExportButtons";

export const metadata: Metadata = { title: "People Development" };

export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const user = await requirePermission("people_development", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const storeId = typeof sp.store === "string" && sp.store ? sp.store : undefined;
  const storeFilter = await storeIdFilter();
  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));

  const [stores, staff] = await Promise.all([
    db.store.findMany({ where: { id: storeFilter, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.staff.findMany({
      where: {
        AND: [
          await staffWhere(),
          { isActive: true },
          q ? { fullName: { contains: q, mode: "insensitive" } } : {},
          storeId ? { assignments: { some: { storeId, endDate: null } } } : {},
        ],
      },
      include: {
        assignments: { where: { endDate: null }, include: { store: { select: { name: true } } } },
        assessments: { orderBy: { date: "desc" }, take: 1, include: { scores: true } },
        developmentGoals: { where: { status: { in: ["OPEN", "IN_PROGRESS"] } }, select: { id: true } },
        trainingRecords: { where: { status: "COMPLETED", date: { gte: yearStart } }, select: { id: true } },
        coachingRecords: { orderBy: { date: "desc" }, take: 1, select: { date: true } },
      },
      orderBy: { fullName: "asc" },
    }),
  ]);

  return (
    <>
      <PageHeader
        num="08"
        title={t("nav.m08")}
        subtitle={t("people.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m08") }]}
        actions={
          <>
            {can(user, "reports", "export") && <ExportButtons kind="people" qs={`period=year${typeof sp.store === "string" && sp.store ? `&store=${sp.store}` : ""}`} />}
            {can(user, "people_development", "approve") && (
              <Link href="/people/criteria" className="btn">
                {t("people.criteria")}
              </Link>
            )}
          </>
        }
      />
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchBox placeholder={t("common.searchPlaceholder")} />
          <UrlSelect param="store" label={t("sales.store")} options={[{ value: "", label: `${t("sales.store")}: ${t("common.all")}` }, ...stores.map((s) => ({ value: s.id, label: s.name }))]} />
          <span className="ml-auto text-[12px] text-muted">
            {t("common.total")}: {staff.length}
          </span>
        </div>
        {staff.length === 0 ? (
          <EmptyState title={q ? t("common.noResults") : t("common.empty")} search={!!q} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("staff.fullName")}</th>
                  <th>{t("staff.currentStore")}</th>
                  <th>{t("people.lastAssessment")}</th>
                  <th className="num">{t("people.avgScore")}</th>
                  <th className="num">{t("people.gaps")}</th>
                  <th className="num">{t("people.openGoals")}</th>
                  <th className="num">{t("people.trainingsYtd")}</th>
                  <th>{t("people.lastCoaching")}</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => {
                  const a = s.assessments[0];
                  const gaps = a ? a.scores.filter((x) => x.score < GAP_BELOW).length : null;
                  return (
                    <tr key={s.id}>
                      <td>
                        <Link href={`/people/${s.id}`} className="font-semibold hover:text-sapphire hover:underline">
                          {s.fullName}
                        </Link>{" "}
                        {s.isDemo && <DemoBadge />}
                        <div className="text-[11.5px] text-muted">{s.position ?? "—"}</div>
                      </td>
                      <td>{s.assignments[0]?.store.name ?? <span className="text-faint">{t("staff.noStore")}</span>}</td>
                      <td>{a ? fmtDate(locale, a.date) : <span className="text-faint">{t("people.never")}</span>}</td>
                      <td className="num font-semibold">{a?.average ? Number(a.average).toFixed(2) : "—"}</td>
                      <td className="num">{gaps === null ? "—" : gaps > 0 ? <span className="badge badge-warn">{gaps}</span> : <span className="badge badge-pos">0</span>}</td>
                      <td className="num">{s.developmentGoals.length}</td>
                      <td className="num">{s.trainingRecords.length}</td>
                      <td>{s.coachingRecords[0] ? fmtDate(locale, s.coachingRecords[0].date) : <span className="text-faint">—</span>}</td>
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
