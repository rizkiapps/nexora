import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, getAccessibleStoreIds, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { DemoBadge } from "@/components/ui/States";
import { RunForm } from "./RunForm";

export const metadata: Metadata = { title: "Checklist" };
const RUN_BADGE: Record<string, string> = { ASSIGNED: "badge-muted", SUBMITTED: "badge-gold", CORRECTION_REQUESTED: "badge-warn", APPROVED: "badge-pos" };

export default async function RunPage({ params }: PageProps<"/operations/runs/[id]">) {
  const user = await requirePermission("operations", "view");
  const { id } = await params;
  const { t, locale } = await getT();
  const run = await db.checklistRun.findUnique({
    where: { id },
    include: { template: true, store: true, assignee: true, items: { orderBy: { sortOrder: "asc" } } },
  });
  const ids = await getAccessibleStoreIds();
  if (!run || (ids !== "ALL" && !ids.includes(run.storeId))) notFound();
  const people = await db.user.findMany({ where: { id: { in: [run.submittedById, run.reviewedById].filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const name = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "—";
  const editable = (run.status === "ASSIGNED" || run.status === "CORRECTION_REQUESTED") && can(user, "operations", "create");
  const reviewable = run.status === "SUBMITTED" && can(user, "operations", "approve");

  return (
    <>
      <PageHeader
        num="10"
        title={run.template.name}
        subtitle={`${run.store.name} · ${fmtDate(locale, run.date)}${run.assignee ? ` · ${run.assignee.fullName}` : ""}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m10"), href: `/operations?store=${run.storeId}` }, { label: run.template.name }]}
        actions={
          <>
            {run.isDemo && <DemoBadge />}
            <span className={`badge ${RUN_BADGE[run.status]}`}>{t(`run.${run.status}` as never)}</span>
          </>
        }
      />
      {run.status === "CORRECTION_REQUESTED" && run.reviewNote && (
        <p className="mb-4 rounded-xl border border-warn/30 bg-warn-soft p-3 text-[13px]">
          <b>{t("run.CORRECTION_REQUESTED")}:</b> {run.reviewNote} <span className="text-muted">({name(run.reviewedById)})</span>
        </p>
      )}
      {(run.submittedAt || run.reviewedAt) && (
        <p className="mb-4 text-[12.5px] text-muted">
          {run.submittedAt && `${t("ops.submittedBy")} ${name(run.submittedById)} · ${fmtDate(locale, run.submittedAt, true)}`}
          {run.reviewedAt && run.status === "APPROVED" && ` — ${t("ops.approvedBy")} ${name(run.reviewedById)} · ${fmtDate(locale, run.reviewedAt, true)}${run.reviewNote ? ` · “${run.reviewNote}”` : ""}`}
        </p>
      )}
      <RunForm runId={run.id} editable={editable} reviewable={reviewable} items={run.items.map((i) => ({ id: i.id, text: i.text, required: i.required, checked: i.checked, note: i.note ?? "" }))} />
    </>
  );
}
