import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { db } from "@/lib/db";
import { can, getAccessibleStoreIds, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { NEXT_STAGES, needsApproval, type Stage } from "@/lib/ops-rules";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/analytics/Kpi";
import { DemoBadge } from "@/components/ui/States";
import { AddEvidence, MoveStage } from "../DisciplineForms";

export const metadata: Metadata = { title: "Discipline case" };

const STAGES: Stage[] = ["OBSERVATION", "REPORTED", "VERIFIED", "FORMAL_ACTION"];

export default async function CasePage({ params }: PageProps<"/discipline/[id]">) {
  const user = await requirePermission("discipline", "view");
  const { id } = await params;
  const { t, locale } = await getT();
  const rec = await db.disciplineRecord.findUnique({ where: { id }, include: { staff: true, store: true } });
  const ids = await getAccessibleStoreIds();
  if (!rec || (ids !== "ALL" && !ids.includes(rec.storeId))) notFound();
  const [files, history, users] = await Promise.all([
    db.attachment.findMany({ where: { entity: "discipline", entityId: id }, select: { id: true, filename: true, mime: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    db.auditLog.findMany({ where: { entity: "discipline", entityId: id }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.user.findMany({ where: { id: { in: [rec.recordedById, rec.verifiedById].filter(Boolean) as string[] } }, select: { id: true, name: true } }),
  ]);
  const name = (uid: string | null) => users.find((u) => u.id === uid)?.name ?? "—";
  const next = NEXT_STAGES[rec.stage as Stage].filter((s) => can(user, "discipline", needsApproval(s) ? "approve" : "edit")) as ("REPORTED" | "VERIFIED" | "FORMAL_ACTION" | "DISMISSED")[];
  const reached = rec.stage === "DISMISSED" ? -1 : STAGES.indexOf(rec.stage as Stage);

  return (
    <>
      <PageHeader
        num="09"
        title={`${t(`dcat.${rec.category}` as never)} · ${rec.staff.fullName}`}
        subtitle={`${rec.store.name} · ${fmtDate(locale, rec.date)}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m09"), href: "/discipline?tab=cases" }, { label: rec.staff.fullName }]}
        actions={
          <>
            {rec.isDemo && <DemoBadge />}
            {next.map((s) => (
              <MoveStage key={s} id={rec.id} to={s} />
            ))}
          </>
        }
      />

      {/* Stage track: the four stages are distinct steps */}
      <ol className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t("discipline.stage")}>
        {STAGES.map((s, i) => (
          <li
            key={s}
            aria-current={rec.stage === s ? "step" : undefined}
            className={`rounded-xl border px-3 py-2.5 text-[12.5px] ${i <= reached ? "border-sapphire bg-[color-mix(in_srgb,var(--sapphire)_10%,transparent)] font-semibold" : "border-line text-muted"}`}
          >
            <span className="mr-1.5 tabular-nums">{i + 1}.</span>
            {t(`stage.${s}` as never)}
          </li>
        ))}
      </ol>
      {rec.stage === "DISMISSED" && <p className="mb-5 rounded-xl bg-panel-2 p-3 text-[13px]">{t("stage.DISMISSED")}: {rec.evaluation}</p>}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card title={t("common.details")}>
          <dl className="grid gap-3 text-[13.5px] sm:grid-cols-2">
            <div className="sm:col-span-2">
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("common.description")}</dt>
              <dd className="mt-0.5 whitespace-pre-line">{rec.description}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("discipline.recordedBy")}</dt>
              <dd>{name(rec.recordedById)}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("discipline.verifiedBy")}</dt>
              <dd>{rec.verifiedAt ? `${name(rec.verifiedById)} · ${fmtDate(locale, rec.verifiedAt, true)}` : "—"}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("discipline.formalAction")}</dt>
              <dd>{rec.formalAction ? t(`formal.${rec.formalAction}` as never) : "—"}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("discipline.followUp")}</dt>
              <dd>
                {rec.followUpAction ?? "—"}
                {rec.followUpDue && <span className="text-muted"> ({fmtDate(locale, rec.followUpDue)})</span>}
              </dd>
            </div>
            {rec.evaluation && rec.stage !== "DISMISSED" && (
              <div className="sm:col-span-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("discipline.evaluation")}</dt>
                <dd className="whitespace-pre-line">{rec.evaluation}</dd>
              </div>
            )}
          </dl>
        </Card>
        <div className="space-y-5">
          <Card title={t("discipline.evidence")} action={can(user, "discipline", "edit") ? <AddEvidence id={rec.id} /> : undefined}>
            {files.length === 0 ? (
              <p className="text-[13px] text-muted">{t("discipline.noEvidence")}</p>
            ) : (
              <ul className="space-y-1.5 text-[13px]">
                {files.map((f) => (
                  <li key={f.id}>
                    <a href={`/api/attachments/${f.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-sapphire hover:underline">
                      <FileText size={14} /> {f.filename}
                    </a>{" "}
                    <span className="text-[11.5px] text-muted">({Math.ceil(f.size / 1024)} KB)</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={t("sales.history")}>
            <ol className="space-y-2 text-[12.5px]">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="badge badge-muted">{h.action}</span> {h.user?.name ?? t("audit.system")} ·{" "}
                  <span className="text-muted">{fmtDate(locale, h.createdAt, true)}</span>
                  {(h.after as { stage?: string } | null)?.stage && <span> → {t(`stage.${(h.after as { stage: string }).stage}` as never)}</span>}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
