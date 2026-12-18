import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate, fmtMoney } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { dateFromIso, isoDate, isoFromDate, todayInTz } from "@/lib/dates";
import { checklistProgress } from "@/lib/ops-rules";
import { addDays } from "@/lib/kpi/periods";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, DemoBadge, EmptyState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { UrlDate, UrlSelect } from "@/components/ui/SearchBox";
import { AssignForm, CorrectiveForm, MaintenanceForm, TemplateForm, TemplateToggle } from "./OpsForms";

export const metadata: Metadata = { title: "Store Operations" };

const RUN_BADGE: Record<string, string> = { ASSIGNED: "badge-muted", SUBMITTED: "badge-gold", CORRECTION_REQUESTED: "badge-warn", APPROVED: "badge-pos" };
const WORK_BADGE: Record<string, string> = { OPEN: "badge-warn", IN_PROGRESS: "badge-gold", DONE: "badge-pos", CANCELLED: "badge-muted" };
const TABS = ["today", "review", "report", "templates", "maintenance", "corrective"] as const;

export default async function OperationsPage({ searchParams }: PageProps<"/operations">) {
  const user = await requirePermission("operations", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as (typeof TABS)[number]) : "today";
  const today = todayInTz((await getSettings())["business.timezone"]);
  const storeFilter = await storeIdFilter();
  const stores = await db.store.findMany({ where: { id: storeFilter, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const storeId = typeof sp.store === "string" && stores.some((s) => s.id === sp.store) ? sp.store : stores[0]?.id;
  const canApprove = can(user, "operations", "approve");

  const header = (
    <>
      <PageHeader num="10" title={t("nav.m10")} subtitle={t("ops.subtitle")} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m10") }]} />
      <Tabs base="/operations" current={tab} tabs={TABS.filter((x) => x !== "templates" || canApprove).map((x) => ({ key: x, label: t(`ops.tab.${x}` as never) }))} />
    </>
  );
  if (!storeId) return (<>{header}<div className="panel"><EmptyState title={t("common.empty")} /></div></>);
  const storeSelect = <UrlSelect param="store" label={t("sales.store")} options={stores.map((s) => ({ value: s.id, label: s.name }))} />;

  const runTable = (runs: Awaited<ReturnType<typeof loadRuns>>, showStore: boolean) =>
    runs.length === 0 ? (
      <EmptyState title={t("common.empty")} />
    ) : (
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{t("ops.template")}</th>
              {showStore && <th>{t("sales.store")}</th>}
              <th>{t("people.date")}</th>
              <th>{t("ops.assignee")}</th>
              <th>{t("ops.progress")}</th>
              <th>{t("common.status")}</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const p = checklistProgress(r.items);
              return (
                <tr key={r.id}>
                  <td>
                    <Link href={`/operations/runs/${r.id}`} className="font-semibold hover:text-sapphire hover:underline">
                      {r.template.name}
                    </Link>{" "}
                    {r.isDemo && <DemoBadge />}
                  </td>
                  {showStore && <td>{r.store.name}</td>}
                  <td>{fmtDate(locale, r.date)}</td>
                  <td>{r.assignee?.fullName ?? <span className="text-faint">—</span>}</td>
                  <td className="tabular-nums">
                    {p.done}/{p.total} <span className="text-muted">({p.pct}%)</span>
                  </td>
                  <td>
                    <span className={`badge ${RUN_BADGE[r.status]}`}>{t(`run.${r.status}` as never)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

  if (tab === "today") {
    const day = typeof sp.date === "string" && isoDate(sp.date) ? sp.date : today;
    const date = dateFromIso(day);
    const [runs, templates, staff] = await Promise.all([
      loadRuns({ storeId, date }),
      db.checklistTemplate.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
      db.staffStoreAssignment.findMany({
        where: { storeId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }] },
        include: { staff: { select: { id: true, fullName: true } } },
      }),
    ]);
    return (
      <>
        {header}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {storeSelect}
            <UrlDate param="date" label={t("people.date")} />
          </div>
          {can(user, "operations", "create") && <AssignForm templates={templates} staff={staff.map((a) => ({ id: a.staff.id, name: a.staff.fullName }))} storeId={storeId} date={day} />}
        </div>
        <div className="panel overflow-hidden">{runTable(runs, false)}</div>
      </>
    );
  }

  if (tab === "review") {
    const runs = await loadRuns({ storeId: storeFilter ? { in: storeFilter.in } : undefined, status: "SUBMITTED" });
    return (
      <>
        {header}
        <p className="mb-3 text-[13px] text-muted">{t("ops.reviewHint")}</p>
        <div className="panel overflow-hidden">{runTable(runs, true)}</div>
      </>
    );
  }

  if (tab === "report") {
    const days = Number(sp.days) === 7 ? 7 : Number(sp.days) === 90 ? 90 : 30;
    const from = dateFromIso(addDays(today, -(days - 1)));
    const runs = await db.checklistRun.findMany({ where: { storeId: storeFilter, date: { gte: from, lte: dateFromIso(today) } }, select: { storeId: true, status: true, date: true } });
    const rows = stores.map((s) => {
      const rs = runs.filter((r) => r.storeId === s.id);
      const c = (st: string) => rs.filter((r) => r.status === st).length;
      const overdue = rs.filter((r) => (r.status === "ASSIGNED" || r.status === "CORRECTION_REQUESTED") && isoFromDate(r.date) < today).length;
      return { s, total: rs.length, approved: c("APPROVED"), submitted: c("SUBMITTED"), correction: c("CORRECTION_REQUESTED"), open: c("ASSIGNED"), overdue };
    });
    return (
      <>
        {header}
        <div className="mb-4">
          <UrlSelect param="days" label={t("ops.window")} options={[{ value: "", label: t("ops.last30") }, { value: "7", label: t("ops.last7") }, { value: "90", label: t("ops.last90") }]} />
        </div>
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("sales.store")}</th>
                  <th className="num">{t("ops.assigned")}</th>
                  <th className="num">{t("run.APPROVED")}</th>
                  <th className="num">{t("run.SUBMITTED")}</th>
                  <th className="num">{t("run.CORRECTION_REQUESTED")}</th>
                  <th className="num">{t("run.ASSIGNED")}</th>
                  <th className="num">{t("ops.overdue")}</th>
                  <th className="num">{t("ops.approvalRate")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.s.id}>
                    <td className="font-semibold">{r.s.name}</td>
                    <td className="num">{r.total}</td>
                    <td className="num">{r.approved}</td>
                    <td className="num">{r.submitted}</td>
                    <td className="num">{r.correction}</td>
                    <td className="num">{r.open}</td>
                    <td className="num">{r.overdue ? <span className="badge badge-neg">{r.overdue}</span> : 0}</td>
                    <td className="num font-semibold">{r.total ? `${((r.approved / r.total) * 100).toFixed(0)}%` : <span className="text-faint">{t("common.na")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  }

  if (tab === "templates") {
    const templates = await db.checklistTemplate.findMany({ include: { items: { orderBy: { sortOrder: "asc" } }, _count: { select: { runs: true } } }, orderBy: [{ isActive: "desc" }, { name: "asc" }] });
    return (
      <>
        {header}
        <div className="mb-4 flex justify-end">{canApprove && <TemplateForm />}</div>
        <div className="grid gap-4 lg:grid-cols-2">
          {templates.map((tp) => (
            <section key={tp.id} className="panel p-5">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{tp.name}</h2>
                  <div className="text-[12px] text-muted">
                    {t(`ctype.${tp.type}` as never)} · {tp.items.length} item · {t("ops.usedTimes", { n: tp._count.runs })}
                  </div>
                </div>
                <ActiveBadge active={tp.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
              </div>
              <ol className="mb-3 list-decimal space-y-0.5 pl-5 text-[12.5px]">
                {tp.items.map((i) => (
                  <li key={i.id}>
                    {i.text} {!i.required && <span className="text-faint">({t("ops.optional")})</span>}
                  </li>
                ))}
              </ol>
              {canApprove && (
                <div className="flex gap-1.5">
                  <TemplateForm template={{ id: tp.id, name: tp.name, type: tp.type, items: tp.items.map((i) => `${i.required ? "" : "~ "}${i.text}`).join("\n") }} />
                  <TemplateToggle id={tp.id} active={tp.isActive} />
                </div>
              )}
            </section>
          ))}
        </div>
      </>
    );
  }

  if (tab === "maintenance") {
    const recs = await db.maintenanceRecord.findMany({ where: { storeId: storeFilter }, include: { store: { select: { name: true } } }, orderBy: [{ status: "asc" }, { date: "desc" }], take: 200 });
    return (
      <>
        {header}
        <div className="mb-4 flex justify-end">{can(user, "operations", "create") && <MaintenanceForm stores={stores} defaultStore={storeId} />}</div>
        <div className="panel overflow-hidden">
          {recs.length === 0 ? (
            <EmptyState title={t("common.empty")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("people.date")}</th>
                    <th>{t("sales.store")}</th>
                    <th>{t("ops.area")}</th>
                    <th>{t("common.description")}</th>
                    <th className="num">{t("ops.cost")}</th>
                    <th>{t("common.status")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {recs.map((m) => (
                    <tr key={m.id}>
                      <td>{fmtDate(locale, m.date)}</td>
                      <td>{m.store.name}</td>
                      <td className="font-semibold">{m.area}</td>
                      <td className="wrap text-[12.5px] text-muted">{m.description}{m.vendor && ` · ${m.vendor}`}</td>
                      <td className="num">{m.cost ? fmtMoney(locale, m.cost.toString()) : "—"}</td>
                      <td>
                        <span className={`badge ${WORK_BADGE[m.status]}`}>{t(`work.${m.status}` as never)}</span>
                      </td>
                      <td className="text-right">
                        {can(user, "operations", "edit") && (
                          <MaintenanceForm
                            stores={stores}
                            defaultStore={storeId}
                            rec={{ id: m.id, storeId: m.storeId, date: isoFromDate(m.date), area: m.area, description: m.description, vendor: m.vendor ?? "", cost: m.cost ? String(Number(m.cost)) : "", status: m.status, doneAt: m.doneAt ? isoFromDate(m.doneAt) : "" }}
                          />
                        )}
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

  // corrective
  const recs = await db.correctiveAction.findMany({ where: { storeId: storeFilter }, include: { store: { select: { name: true } } }, orderBy: [{ status: "asc" }, { dueDate: "asc" }], take: 200 });
  return (
    <>
      {header}
      <div className="mb-4 flex justify-end">{can(user, "operations", "create") && <CorrectiveForm stores={stores} defaultStore={storeId} />}</div>
      <div className="panel overflow-hidden">
        {recs.length === 0 ? (
          <EmptyState title={t("common.empty")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("sales.store")}</th>
                  <th>{t("ops.source")}</th>
                  <th>{t("common.description")}</th>
                  <th>{t("ops.owner")}</th>
                  <th>{t("ops.due")}</th>
                  <th>{t("common.status")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {recs.map((c) => {
                  const late = c.dueDate && c.status !== "DONE" && c.status !== "CANCELLED" && isoFromDate(c.dueDate) < today;
                  return (
                    <tr key={c.id}>
                      <td>{c.store.name}</td>
                      <td>{t(`csrc.${c.source}` as never)}</td>
                      <td className="wrap text-[12.5px]">
                        {c.description}
                        {c.resolution && <div className="text-muted">✓ {c.resolution}</div>}
                      </td>
                      <td>{c.owner ?? "—"}</td>
                      <td className={late ? "font-semibold text-neg" : ""}>{c.dueDate ? fmtDate(locale, c.dueDate) : "—"}</td>
                      <td>
                        <span className={`badge ${WORK_BADGE[c.status]}`}>{t(`work.${c.status}` as never)}</span>
                      </td>
                      <td className="text-right">
                        {can(user, "operations", "edit") && (
                          <CorrectiveForm
                            stores={stores}
                            defaultStore={storeId}
                            rec={{ id: c.id, storeId: c.storeId, source: c.source, description: c.description, owner: c.owner ?? "", dueDate: c.dueDate ? isoFromDate(c.dueDate) : "", status: c.status, resolution: c.resolution ?? "" }}
                          />
                        )}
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

function loadRuns(where: { storeId?: string | { in: string[] }; date?: Date; status?: "SUBMITTED" }) {
  return db.checklistRun.findMany({
    where,
    include: { template: { select: { name: true } }, store: { select: { name: true } }, assignee: { select: { fullName: true } }, items: { select: { required: true, checked: true } } },
    orderBy: [{ date: "desc" }, { template: { name: "asc" } }],
    take: 200,
  });
}
