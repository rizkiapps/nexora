import Link from "next/link";
import type { Metadata } from "next";
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from "lucide-react";
import { can, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { resolveFilter } from "@/lib/kpi/filter";
import { salesTargets, totalsByStore } from "@/lib/kpi/engine";
import { evaluateAlerts, type Severity } from "@/lib/kpi/alerts";
import { addDays, daysBetween, monthsInRange, shiftYears } from "@/lib/kpi/periods";
import { fmtNum, fmtPct, fmtRange } from "@/lib/kpi/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/analytics/Kpi";
import { db } from "@/lib/db";
import { stockOnHand } from "@/lib/inventory";
import { dateFromIso } from "@/lib/dates";

export const metadata: Metadata = { title: "Notification Center" };

const ICON: Record<Severity, typeof Info> = { critical: OctagonAlert, warning: AlertTriangle, info: Info, good: CheckCircle2 };
const TONE: Record<Severity, string> = { critical: "text-neg bg-neg-soft", warning: "text-warn bg-warn-soft", info: "text-sapphire bg-[color-mix(in_srgb,var(--sapphire)_12%,transparent)]", good: "text-pos bg-pos-soft" };

/** Month-to-date alerts per store, computed live from saved data with the configured thresholds. */
export default async function NotificationsPage() {
  const user = await requirePermission("notification", "view");
  const { t, locale } = await getT();
  const f = await resolveFilter({ period: "month" }, "month");
  const r = f.period.current; // month to date
  const ly = { from: shiftYears(r.from, -1), to: shiftYears(r.to, -1) };
  const [cur, last, tg] = await Promise.all([
    totalsByStore(f.storeIds, r),
    totalsByStore(f.storeIds, ly),
    salesTargets(f.storeIds, f.period.full, "NONE"),
  ]);
  const daysInMonth = monthsInRange(f.period.full)[0].daysInMonth;
  const elapsed = daysBetween(r);
  const pastDays = Math.max(0, elapsed - 1); // traffic for today may still be pending

  const rows = f.stores
    .filter((s) => f.storeIds.includes(s.id) && s.isActive)
    .map((s) => {
      const c = cur.get(s.id);
      // Past days in range when the store was open, minus days with traffic (excluding today).
      const openFrom = s.openingDate && s.openingDate > r.from ? s.openingDate : r.from;
      const yesterday = addDays(r.to, -1);
      const openPast = openFrom > yesterday ? 0 : daysBetween({ from: openFrom, to: yesterday });
      const trafficPast = Math.min(c?.trafficDays ?? 0, pastDays);
      return {
        storeId: s.id,
        storeName: s.name,
        net: c?.net ?? 0,
        lyNet: last.get(s.id)?.net ?? 0,
        monthTarget: tg.byKey.get(s.id) ?? null,
        invoicesOnTrafficDays: c?.invoicesOnTrafficDays ?? 0,
        traffic: c?.traffic ?? 0,
        trafficDays: c?.trafficDays ?? 0,
        elapsedDays: elapsed,
        daysInMonth,
        missingTrafficDays: Math.max(0, openPast - trafficPast),
      };
    });

  const COUNT_KINDS = ["trafficMissing", "checklistOverdue", "approvalPending", "attendanceIssues", "lowStock", "vmNew", "vmOverdue", "vmRevision", "vmReview"];
  const valueText = (kind: string, v: number) => (COUNT_KINDS.includes(kind) ? fmtNum(locale, v) : fmtPct(locale, v));
  const href = (kind: string, storeId: string) =>
    kind === "trafficMissing" ? `/sales/traffic?store=${storeId}` : kind === "lowConversion" ? `/kpi?store=${storeId}` : `/?store=${storeId}`;
  const th = {
    scrMinPct: Number(f.settings["notify.scrMinPct"]),
    declinePct: Number(f.settings["notify.declinePct"]),
    paceWarnPct: Number(f.settings["notify.paceWarnPct"]),
    trafficMissingDays: Number(f.settings["notify.trafficMissingDays"]),
  };
  const salesAlerts = evaluateAlerts(rows, th);

  // Phase 4 alerts: overdue checklists, pending approvals, attendance issues, low stock.
  type OpsAlert = { kind: string; severity: Severity; storeId: string; storeName: string; value: number; href: string };
  const ops: OpsAlert[] = [];
  const active = f.stores.filter((s) => f.storeIds.includes(s.id) && s.isActive);
  const today = dateFromIso(f.today);
  const monthStart = dateFromIso(r.from);
  const [runs, discipline, attendance] = await Promise.all([
    db.checklistRun.groupBy({ by: ["storeId", "status"], where: { storeId: { in: f.storeIds }, OR: [{ status: "SUBMITTED" }, { status: { in: ["ASSIGNED", "CORRECTION_REQUESTED"] }, date: { lt: today } }] }, _count: true }),
    db.disciplineRecord.groupBy({ by: ["storeId"], where: { storeId: { in: f.storeIds }, stage: "REPORTED" }, _count: true }),
    db.attendanceRecord.groupBy({ by: ["storeId", "staffId"], where: { storeId: { in: f.storeIds }, date: { gte: monthStart, lte: today }, status: { in: ["LATE", "ABSENT"] } }, _count: true }),
  ]);
  const attLimit = Number(f.settings["notify.attendanceIssues"]);
  for (const st of active) {
    const overdue = runs.filter((x) => x.storeId === st.id && x.status !== "SUBMITTED").reduce((a, x) => a + x._count, 0);
    const submitted = runs.filter((x) => x.storeId === st.id && x.status === "SUBMITTED").reduce((a, x) => a + x._count, 0);
    const reported = discipline.find((x) => x.storeId === st.id)?._count ?? 0;
    const people = attendance.filter((x) => x.storeId === st.id && x._count > attLimit).length;
    if (overdue) ops.push({ kind: "checklistOverdue", severity: "warning", storeId: st.id, storeName: st.name, value: overdue, href: `/operations?store=${st.id}` });
    if (submitted + reported) ops.push({ kind: "approvalPending", severity: "info", storeId: st.id, storeName: st.name, value: submitted + reported, href: submitted ? "/operations?tab=review" : "/discipline?tab=cases&stage=REPORTED" });
    if (people) ops.push({ kind: "attendanceIssues", severity: "warning", storeId: st.id, storeName: st.name, value: people, href: `/discipline?tab=recap&store=${st.id}` });
    const policies = await db.stockPolicy.findMany({ where: { storeId: st.id } });
    if (policies.length) {
      const oh = await stockOnHand(st.id);
      const low = policies.filter((p) => oh.has(p.productId) && oh.get(p.productId)!.onHand < p.minStock).length;
      if (low) ops.push({ kind: "lowStock", severity: low > 3 ? "critical" : "warning", storeId: st.id, storeName: st.name, value: low, href: `/inventory?store=${st.id}` });
    }
  }
  // Visual Merchandising: guidelines a store has not answered, revisions asked, reviews waiting.
  const guides = await db.vmGuide.findMany({ where: { isActive: true }, select: { id: true, dueDate: true, submissions: { where: { storeId: { in: f.storeIds } }, orderBy: { createdAt: "desc" }, select: { storeId: true, status: true } } } });
  const canReviewVm = can(user, "visual_merchandising", "approve");
  for (const st of active) {
    let fresh = 0, late = 0, revision = 0, review = 0;
    for (const g of guides) {
      const s = g.submissions.find((x) => x.storeId === st.id);
      if (!s) {
        if (g.dueDate && g.dueDate < today) late++;
        else fresh++;
      } else if (s.status === "REVISION") revision++;
      else if (s.status === "SUBMITTED") review++;
    }
    const vmHref = "/visual-merchandising";
    if (late) ops.push({ kind: "vmOverdue", severity: "warning", storeId: st.id, storeName: st.name, value: late, href: vmHref });
    if (fresh) ops.push({ kind: "vmNew", severity: "info", storeId: st.id, storeName: st.name, value: fresh, href: vmHref });
    if (revision) ops.push({ kind: "vmRevision", severity: "warning", storeId: st.id, storeName: st.name, value: revision, href: vmHref });
    if (review && canReviewVm) ops.push({ kind: "vmReview", severity: "info", storeId: st.id, storeName: st.name, value: review, href: vmHref });
  }
  const order: Record<Severity, number> = { critical: 0, warning: 1, info: 2, good: 3 };
  const alerts = [
    ...salesAlerts.map((a) => ({ ...a, href: href(a.kind, a.storeId) })),
    ...ops,
  ].sort((a, b) => order[a.severity] - order[b.severity]);

  return (
    <>
      <PageHeader title={t("nav.notifications")} subtitle={`${t("notif.subtitle")} · ${fmtRange(locale, r.from, r.to)}`} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.notifications") }]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <Card title={t("notif.active", { n: alerts.length })}>
          {alerts.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-muted">{t("notif.none")}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {alerts.map((a, i) => {
                const Icon = ICON[a.severity];
                return (
                  <li key={i}>
                    <Link href={a.href} className="flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-panel-2">
                      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${TONE[a.severity]}`}>
                        <Icon size={17} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{t(`notif.kind.${a.kind}` as never)}</span>
                          <span className={`badge ${a.severity === "critical" ? "badge-neg" : a.severity === "warning" ? "badge-warn" : a.severity === "good" ? "badge-pos" : "badge-muted"}`}>
                            {t(`notif.sev.${a.severity}` as never)}
                          </span>
                        </span>
                        <span className="block text-[12.5px] text-muted">
                          {a.storeName} · {t(`notif.msg.${a.kind}` as never, { v: valueText(a.kind, a.value) ?? "" })}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <div className="space-y-5">
          <Card title={t("notif.thresholds")}>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between"><dt className="text-muted">{t("notif.th.scr")}</dt><dd className="font-semibold">{th.scrMinPct}%</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t("notif.th.decline")}</dt><dd className="font-semibold">−{th.declinePct}%</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t("notif.th.pace")}</dt><dd className="font-semibold">{th.paceWarnPct}%</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t("notif.th.traffic")}</dt><dd className="font-semibold">{th.trafficMissingDays}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t("notif.th.attendance")}</dt><dd className="font-semibold">{attLimit}</dd></div>
            </dl>
            <Link href="/settings?tab=business" className="mt-3 inline-block text-[12px] font-semibold text-sapphire hover:underline">{t("notif.edit")}</Link>
          </Card>
        </div>
      </div>
    </>
  );
}
