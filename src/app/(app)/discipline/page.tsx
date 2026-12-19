import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { staffWhere } from "@/lib/staff-access";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { dateFromIso, daysOfMonth, isoDate, isYearMonth, todayInTz } from "@/lib/dates";
import { breakOverrun } from "@/lib/ops-rules";
import { PageHeader } from "@/components/ui/PageHeader";
import { ExportButtons } from "@/components/analytics/ExportButtons";
import { DemoBadge, EmptyState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { UrlDate, UrlSelect } from "@/components/ui/SearchBox";
import { AttendanceGrid } from "./AttendanceGrid";
import { NewCaseForm } from "./DisciplineForms";

export const metadata: Metadata = { title: "Discipline & Attendance" };

const STAGE_BADGE: Record<string, string> = { OBSERVATION: "badge-muted", REPORTED: "badge-gold", VERIFIED: "badge-warn", FORMAL_ACTION: "badge-neg", DISMISSED: "badge-muted" };

export default async function DisciplinePage({ searchParams }: PageProps<"/discipline">) {
  const user = await requirePermission("discipline", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const tab = sp.tab === "recap" ? "recap" : sp.tab === "cases" ? "cases" : "attendance";
  const settings = await getSettings();
  const today = todayInTz(settings["business.timezone"]);
  const storeFilter = await storeIdFilter();
  const stores = await db.store.findMany({ where: { id: storeFilter, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const storeId = typeof sp.store === "string" && stores.some((s) => s.id === sp.store) ? sp.store : stores[0]?.id;

  // Downloads follow the store and month on screen (cases: the whole year so far).
  const exportMonth = typeof sp.month === "string" && isYearMonth(sp.month) ? sp.month : today.slice(0, 7);
  const monthEnd = new Date(Date.UTC(Number(exportMonth.slice(0, 4)), Number(exportMonth.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const exportQs = `${storeId ? `store=${storeId}&` : ""}${tab === "cases" ? "period=year" : `period=month&date=${monthEnd < today ? monthEnd : today}`}`;
  const header = (
    <>
      <PageHeader
        num="09"
        title={t("nav.m09")}
        subtitle={t("discipline.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m09") }]}
        actions={
          can(user, "reports", "export") && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-muted">{t(tab === "cases" ? "rep.k.discipline" : "rep.k.attendance")}:</span>
              <ExportButtons kind={tab === "cases" ? "discipline" : "attendance"} qs={exportQs} compact />
            </div>
          )
        }
      />
      <Tabs
        base="/discipline"
        current={tab}
        tabs={[
          { key: "attendance", label: t("discipline.tabAttendance") },
          { key: "recap", label: t("discipline.tabRecap") },
          { key: "cases", label: t("discipline.tabCases") },
        ]}
      />
    </>
  );
  if (!storeId) return (<>{header}<div className="panel"><EmptyState title={t("common.empty")} /></div></>);

  // ── Daily attendance entry
  if (tab === "attendance") {
    const day = typeof sp.date === "string" && isoDate(sp.date) && sp.date <= today ? sp.date : today;
    const date = dateFromIso(day);
    const [assigned, records] = await Promise.all([
      db.staffStoreAssignment.findMany({
        where: { storeId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }] },
        include: { staff: { select: { id: true, fullName: true } } },
        orderBy: { staff: { fullName: "asc" } },
      }),
      db.attendanceRecord.findMany({ where: { storeId, date } }),
    ]);
    const rec = new Map(records.map((r) => [r.staffId, r]));
    const defStart = String(settings["attendance.defaultStart"]);
    return (
      <>
        {header}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <UrlSelect param="store" label={t("sales.store")} options={stores.map((s) => ({ value: s.id, label: s.name }))} />
          <UrlDate param="date" label={t("people.date")} max={today} />
        </div>
        <AttendanceGrid
          key={`${storeId}-${day}`}
          storeId={storeId}
          date={day}
          grace={Number(settings["attendance.graceMinutes"])}
          breakAllowed={Number(settings["attendance.breakAllowedMinutes"])}
          readOnly={!can(user, "discipline", "create")}
          rows={assigned.map((a) => {
            const r = rec.get(a.staffId);
            return {
              staffId: a.staffId,
              name: a.staff.fullName,
              status: r?.status ?? "",
              scheduledStart: r?.scheduledStart ?? defStart,
              checkIn: r?.checkIn ?? "",
              checkOut: r?.checkOut ?? "",
              breakMinutes: r?.breakMinutes == null ? "" : String(r.breakMinutes),
              note: r?.note ?? "",
            };
          })}
        />
      </>
    );
  }

  // ── Monthly recap
  if (tab === "recap") {
    const month = typeof sp.month === "string" && isYearMonth(sp.month) ? sp.month : today.slice(0, 7);
    const days = daysOfMonth(month).filter((d) => d <= today);
    const range = { gte: dateFromIso(`${month}-01`), lte: dateFromIso(days.at(-1) ?? `${month}-01`) };
    const [assigned, records] = await Promise.all([
      db.staffStoreAssignment.findMany({
        where: { storeId, startDate: { lte: range.lte }, OR: [{ endDate: null }, { endDate: { gte: range.gte } }] },
        include: { staff: { select: { id: true, fullName: true } } },
      }),
      db.attendanceRecord.findMany({ where: { storeId, date: range } }),
    ]);
    const allowed = Number(settings["attendance.breakAllowedMinutes"]);
    const people = [...new Map(assigned.map((a) => [a.staffId, a])).values()].map((a) => {
      const rs = records.filter((r) => r.staffId === a.staffId);
      // Days in the month this person was assigned to the store (up to today).
      const assignedDays = days.filter((d) => a.startDate.toISOString().slice(0, 10) <= d && (!a.endDate || a.endDate.toISOString().slice(0, 10) >= d)).length;
      const c = (s: string) => rs.filter((r) => r.status === s).length;
      return {
        id: a.staffId,
        name: a.staff.fullName,
        present: c("PRESENT"),
        late: c("LATE"),
        lateMin: rs.reduce((x, r) => x + r.lateMinutes, 0),
        absent: c("ABSENT"),
        leave: c("LEAVE"),
        sick: c("SICK"),
        off: c("OFF"),
        breakOver: rs.filter((r) => breakOverrun(r.breakMinutes, allowed) > 0).length,
        notRecorded: Math.max(0, assignedDays - rs.length),
      };
    });
    return (
      <>
        {header}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <UrlSelect param="store" label={t("sales.store")} options={stores.map((s) => ({ value: s.id, label: s.name }))} />
          <UrlDate param="month" label={t("traffic.month")} type="month" max={today.slice(0, 7)} />
        </div>
        <div className="panel overflow-hidden">
          {people.length === 0 ? (
            <EmptyState title={t("common.empty")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("staff.fullName")}</th>
                    <th className="num">{t("att.PRESENT")}</th>
                    <th className="num">{t("att.LATE")}</th>
                    <th className="num">{t("att.lateMinutes")}</th>
                    <th className="num">{t("att.ABSENT")}</th>
                    <th className="num">{t("att.LEAVE")}</th>
                    <th className="num">{t("att.SICK")}</th>
                    <th className="num">{t("att.OFF")}</th>
                    <th className="num">{t("att.breakOverDays")}</th>
                    <th className="num">{t("att.notRecorded")}</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <td className="font-semibold">{p.name}</td>
                      <td className="num">{p.present}</td>
                      <td className="num">{p.late ? <span className="badge badge-warn">{p.late}</span> : 0}</td>
                      <td className="num">{p.lateMin}</td>
                      <td className="num">{p.absent ? <span className="badge badge-neg">{p.absent}</span> : 0}</td>
                      <td className="num">{p.leave}</td>
                      <td className="num">{p.sick}</td>
                      <td className="num">{p.off}</td>
                      <td className="num">{p.breakOver}</td>
                      <td className="num text-muted">{p.notRecorded}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="mt-3 text-[12px] text-muted">{t("att.recapNote")}</p>
      </>
    );
  }

  // ── Discipline cases
  const stage = typeof sp.stage === "string" && sp.stage ? sp.stage : undefined;
  const [cases, staff] = await Promise.all([
    db.disciplineRecord.findMany({
      where: { storeId: storeFilter, stage: stage as never },
      include: { staff: { select: { fullName: true } }, store: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
    }),
    db.staff.findMany({ where: { AND: [await staffWhere(), { isActive: true }] }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
  ]);
  return (
    <>
      {header}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <UrlSelect
          param="stage"
          label={t("discipline.stage")}
          options={[{ value: "", label: `${t("discipline.stage")}: ${t("common.all")}` }, ...["OBSERVATION", "REPORTED", "VERIFIED", "FORMAL_ACTION", "DISMISSED"].map((s) => ({ value: s, label: t(`stage.${s}` as never) }))]}
        />
        {can(user, "discipline", "create") && <NewCaseForm staff={staff.map((s) => ({ id: s.id, name: s.fullName }))} />}
      </div>
      <div className="panel overflow-hidden">
        {cases.length === 0 ? (
          <EmptyState title={t("common.empty")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("people.date")}</th>
                  <th>{t("staff.fullName")}</th>
                  <th>{t("sales.store")}</th>
                  <th>{t("discipline.category")}</th>
                  <th>{t("discipline.stage")}</th>
                  <th>{t("common.description")}</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((c) => (
                  <tr key={c.id}>
                    <td>{fmtDate(locale, c.date)}</td>
                    <td>
                      <Link href={`/discipline/${c.id}`} className="font-semibold hover:text-sapphire hover:underline">
                        {c.staff.fullName}
                      </Link>{" "}
                      {c.isDemo && <DemoBadge />}
                    </td>
                    <td>{c.store.name}</td>
                    <td>{t(`dcat.${c.category}` as never)}</td>
                    <td>
                      <span className={`badge ${STAGE_BADGE[c.stage]}`}>{t(`stage.${c.stage}` as never)}</span>
                      {c.formalAction && <span className="badge badge-neg ml-1">{t(`formal.${c.formalAction}` as never)}</span>}
                    </td>
                    <td className="wrap max-w-[28rem] text-[12.5px] text-muted">{c.description}</td>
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
