import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission } from "@/lib/auth/current";
import { staffWhere } from "@/lib/staff-access";
import { getT } from "@/lib/i18n/server";
import { fmtDate, labelOr } from "@/lib/i18n";
import { GAP_BELOW } from "@/lib/ops-rules";
import { isoFromDate } from "@/lib/dates";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/analytics/Kpi";
import { DemoBadge } from "@/components/ui/States";
import { AssessmentForm, CareerForm, CoachingForm, GoalForm, TrainingForm } from "../PeopleForms";
import { PeoplePhotos } from "../PeoplePhotos";
import { ExportButtons } from "@/components/analytics/ExportButtons";

export const metadata: Metadata = { title: "People Development" };

const GOAL_BADGE: Record<string, string> = { OPEN: "badge-muted", IN_PROGRESS: "badge-gold", DONE: "badge-pos", CANCELLED: "badge-neg" };
const TRAIN_BADGE: Record<string, string> = { ASSIGNED: "badge-gold", COMPLETED: "badge-pos", CANCELLED: "badge-neg" };

export default async function PersonPage({ params }: PageProps<"/people/[id]">) {
  const user = await requirePermission("people_development", "view");
  const { id } = await params;
  const { t, locale } = await getT();
  const staff = await db.staff.findFirst({
    where: { AND: [{ id }, await staffWhere()] },
    include: {
      assignments: { where: { endDate: null }, include: { store: true } },
      assessments: { orderBy: { date: "desc" }, include: { scores: { include: { criterion: true } } } },
      developmentGoals: { orderBy: [{ status: "asc" }, { targetDate: "asc" }] },
      trainingRecords: { orderBy: { date: "desc" } },
      coachingRecords: { orderBy: { date: "desc" } },
      careerEvents: { orderBy: { date: "desc" } },
    },
  });
  if (!staff) notFound();
  const criteria = await db.assessmentCriterion.findMany({ where: { isActive: true }, orderBy: [{ area: "asc" }, { sortOrder: "asc" }] });
  const areas = [...new Set(criteria.map((c) => c.area))];
  const canCreate = can(user, "people_development", "create");
  const canEdit = can(user, "people_development", "edit");

  // Latest score per criterion across all assessments = current competency profile.
  const latest = new Map<string, { score: number; date: Date; name: string; area: string; comment: string | null }>();
  for (const a of staff.assessments)
    for (const s of a.scores) if (!latest.has(s.criterionId)) latest.set(s.criterionId, { score: s.score, date: a.date, name: s.criterion.name, area: s.criterion.area, comment: s.comment });
  const byArea = new Map<string, { name: string; score: number; date: Date; comment: string | null }[]>();
  for (const v of latest.values()) (byArea.get(v.area) ?? byArea.set(v.area, []).get(v.area)!).push(v);
  // Documentation: general photos of the person plus those linked to a training or coaching.
  const trainingIds = staff.trainingRecords.map((x) => x.id);
  const coachingIds = staff.coachingRecords.map((x) => x.id);
  const atts = await db.attachment.findMany({
    where: { OR: [{ entity: "people", entityId: staff.id }, { entity: "training", entityId: { in: trainingIds } }, { entity: "coaching", entityId: { in: coachingIds } }] },
    select: { id: true, entity: true, entityId: true, filename: true, mime: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const trainingTitle = new Map(staff.trainingRecords.map((x) => [x.id, `${t("people.training")}: ${x.title}`]));
  const coachingTitle = new Map(staff.coachingRecords.map((x) => [x.id, `${t("people.coaching")}: ${x.topic} (${fmtDate(locale, x.date)})`]));
  const photoItems = atts.map((a) => ({
    id: a.id,
    filename: a.filename,
    mime: a.mime,
    label: a.entity === "training" ? (trainingTitle.get(a.entityId) ?? a.filename) : a.entity === "coaching" ? (coachingTitle.get(a.entityId) ?? a.filename) : t("photo.general"),
    date: fmtDate(locale, a.createdAt),
  }));
  const photoLinks = [
    ...staff.trainingRecords.map((x) => ({ value: `training:${x.id}`, label: trainingTitle.get(x.id)! })),
    ...staff.coachingRecords.map((x) => ({ value: `coaching:${x.id}`, label: coachingTitle.get(x.id)! })),
  ];
  const prevAvg = staff.assessments[1]?.average ? Number(staff.assessments[1].average) : null;
  const lastAvg = staff.assessments[0]?.average ? Number(staff.assessments[0].average) : null;

  return (
    <>
      <PageHeader
        num="08"
        title={staff.fullName}
        subtitle={`${staff.position ?? "—"} · ${staff.assignments[0]?.store.name ?? t("staff.noStore")}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m08"), href: "/people" }, { label: staff.fullName }]}
        actions={
          <>
            {staff.isDemo && <DemoBadge />}
            <Link href={`/staff/${staff.id}`} className="btn">
              {t("people.profile")}
            </Link>
            {can(user, "reports", "export") && <ExportButtons kind="people" qs={`staff=${staff.id}&period=year`} compact />}
          </>
        }
      />

      <div className="mb-5 grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card title={t("people.competency")} action={canCreate && criteria.length > 0 ? <AssessmentForm staffId={staff.id} criteria={criteria} /> : undefined}>
          {latest.size === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">{t("people.noAssessment")}</p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-4 text-[13px]">
                <span>
                  {t("people.avgScore")}: <b className="tabular-nums">{lastAvg?.toFixed(2) ?? "—"}</b>
                </span>
                {prevAvg !== null && lastAvg !== null && (
                  <span className={lastAvg >= prevAvg ? "text-pos" : "text-neg"}>
                    {lastAvg >= prevAvg ? "▲" : "▼"} {Math.abs(lastAvg - prevAvg).toFixed(2)} {t("people.vsPrevAssessment")}
                  </span>
                )}
              </div>
              <div className="space-y-4">
                {[...byArea.entries()].map(([area, rows]) => (
                  <div key={area}>
                    <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-muted">{labelOr(t, `area.${area}`, area)}</div>
                    <ul className="space-y-1.5">
                      {rows.map((r) => (
                        <li key={r.name} className="grid grid-cols-[1fr_110px_44px] items-center gap-3 text-[13px]">
                          <span title={r.comment ?? undefined}>
                            {r.name}
                            {r.score < GAP_BELOW && <span className="badge badge-warn ml-2">{t("people.gap")}</span>}
                          </span>
                          <span className="flex gap-1" aria-hidden>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <span key={n} className={`h-2 flex-1 rounded-full ${n <= r.score ? (r.score < GAP_BELOW ? "bg-warn" : "bg-[var(--series-1)]") : "bg-panel-2"}`} />
                            ))}
                          </span>
                          <span className="text-right font-semibold tabular-nums">{r.score}/5</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card title={t("people.history")}>
          {staff.assessments.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">{t("people.noAssessment")}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] text-[13px]">
              {staff.assessments.map((a) => (
                <li key={a.id} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {fmtDate(locale, a.date)} · {t(`people.type${a.type}`)}
                    </span>
                    <span className="tabular-nums">
                      {a.average ? Number(a.average).toFixed(2) : "—"}
                      {a.rating && <span className="badge badge-gold ml-2">{t(`people.rating${a.rating}` as never)}</span>}
                    </span>
                  </div>
                  {(a.strengths || a.gaps) && (
                    <div className="mt-1 text-[12px] text-muted">
                      {a.strengths && <div>+ {a.strengths}</div>}
                      {a.gaps && <div>− {a.gaps}</div>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={t("people.idp")} className="mb-5" action={canCreate ? <GoalForm staffId={staff.id} areas={areas} /> : undefined}>
        {staff.developmentGoals.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-muted">{t("common.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("people.goalTitle")}</th>
                  <th>{t("people.area")}</th>
                  <th>{t("people.targetDate")}</th>
                  <th>{t("common.status")}</th>
                  <th>{t("people.evaluation")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {staff.developmentGoals.map((g) => (
                  <tr key={g.id}>
                    <td className="wrap font-semibold">
                      {g.title}
                      {g.action && <div className="text-[12px] font-normal text-muted">{g.action}</div>}
                    </td>
                    <td className="text-[12.5px]">{g.area ? labelOr(t, `area.${g.area}`, g.area) : "—"}</td>
                    <td>{g.targetDate ? fmtDate(locale, g.targetDate) : "—"}</td>
                    <td>
                      <span className={`badge ${GOAL_BADGE[g.status]}`}>{t(`goal.${g.status}` as never)}</span>
                    </td>
                    <td className="wrap text-[12.5px] text-muted">{g.evaluation ?? "—"}</td>
                    <td className="text-right">
                      {canEdit && (
                        <GoalForm
                          staffId={staff.id}
                          areas={areas}
                          goal={{ id: g.id, title: g.title, area: g.area ?? "", action: g.action ?? "", targetDate: g.targetDate ? isoFromDate(g.targetDate) : "", status: g.status, evaluation: g.evaluation ?? "" }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={t("people.training")} action={canCreate ? <TrainingForm staffId={staff.id} /> : undefined}>
          {staff.trainingRecords.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-muted">{t("common.empty")}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] text-[13px]">
              {staff.trainingRecords.map((x) => (
                <li key={x.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div>
                    <div className="font-semibold">{x.title}</div>
                    <div className="text-[12px] text-muted">
                      {fmtDate(locale, x.date)}
                      {x.provider && ` · ${x.provider}`}
                      {x.hours && ` · ${Number(x.hours)} ${t("people.hoursShort")}`}
                    </div>
                    {x.result && <div className="mt-0.5 text-[12px]">{x.result}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`badge ${TRAIN_BADGE[x.status]}`}>{t(`training.${x.status}` as never)}</span>
                    {canEdit && (
                      <TrainingForm
                        staffId={staff.id}
                        training={{ id: x.id, title: x.title, provider: x.provider ?? "", date: isoFromDate(x.date), hours: x.hours ? String(Number(x.hours)) : "", status: x.status, result: x.result ?? "" }}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t("people.coaching")} action={canCreate ? <CoachingForm staffId={staff.id} /> : undefined}>
          {staff.coachingRecords.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-muted">{t("common.empty")}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] text-[13px]">
              {staff.coachingRecords.map((c) => (
                <li key={c.id} className="py-2.5">
                  <div className="font-semibold">
                    {fmtDate(locale, c.date)} · {c.topic}
                  </div>
                  {c.notes && <div className="mt-0.5 whitespace-pre-line text-[12.5px] text-muted">{c.notes}</div>}
                  {c.followUp && (
                    <div className="mt-1 text-[12px]">
                      → {c.followUp}
                      {c.followUpDate && <span className="text-muted"> ({fmtDate(locale, c.followUpDate)})</span>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t("people.career")} action={can(user, "people_development", "approve") ? <CareerForm staffId={staff.id} position={staff.position ?? ""} /> : undefined}>
          {staff.careerEvents.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-muted">{t("common.empty")}</p>
          ) : (
            <ol className="relative ml-1 border-l border-line-strong pl-5 text-[13px]">
              {staff.careerEvents.map((e) => (
                <li key={e.id} className="mb-4 last:mb-0">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-gold" />
                  <div className="font-semibold">
                    {t(`career.${e.type}` as never)} · <span className="font-normal text-muted">{fmtDate(locale, e.date)}</span>
                  </div>
                  {(e.fromValue || e.toValue) && (
                    <div className="text-[12.5px]">
                      {e.fromValue ?? "—"} → {e.toValue ?? "—"}
                    </div>
                  )}
                  {e.notes && <div className="text-[12px] text-muted">{e.notes}</div>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card title={t("photo.title")} className="mt-5">
        <PeoplePhotos staffId={staff.id} items={photoItems} links={photoLinks} canAdd={canCreate} canDelete={canEdit} />
      </Card>
    </>
  );
}
