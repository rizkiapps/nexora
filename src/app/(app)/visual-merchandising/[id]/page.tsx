import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CalendarClock } from "lucide-react";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { todayInTz, isoFromDate } from "@/lib/dates";
import { storeState, VM_BADGE } from "@/lib/vm-rules";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/analytics/Kpi";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { ArchiveGuide, GuideFiles, GuideForm, ReviewForm, SubmitDisplay } from "../VmForms";

export const metadata: Metadata = { title: "Visual Merchandising" };

export default async function GuidePage({ params }: PageProps<"/visual-merchandising/[id]">) {
  const user = await requirePermission("visual_merchandising", "view");
  const { id } = await params;
  const { t, locale } = await getT();
  const guide = await db.vmGuide.findUnique({ where: { id } });
  if (!guide) notFound();
  const today = todayInTz((await getSettings())["business.timezone"]);
  const stores = await db.store.findMany({ where: { id: await storeIdFilter(), isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const storeIds = stores.map((s) => s.id);
  const [guideFiles, subs] = await Promise.all([
    db.attachment.findMany({ where: { entity: "vm_guide", entityId: id }, orderBy: { createdAt: "asc" }, select: { id: true, filename: true, mime: true } }),
    db.vmSubmission.findMany({ where: { guideId: id, storeId: { in: storeIds } }, orderBy: { createdAt: "desc" } }),
  ]);
  const subFiles = await db.attachment.findMany({ where: { entity: "vm_submission", entityId: { in: subs.map((s) => s.id) } }, orderBy: { createdAt: "asc" }, select: { id: true, entityId: true, filename: true, mime: true } });
  const latest = new Map<string, (typeof subs)[number]>();
  for (const s of subs) if (!latest.has(s.storeId)) latest.set(s.storeId, s);
  const due = guide.dueDate ? isoFromDate(guide.dueDate) : null;
  const isHq = can(user, "visual_merchandising", "approve");
  const canSubmit = can(user, "visual_merchandising", "create") && guide.isActive && stores.length > 0;

  return (
    <>
      <PageHeader
        num="14"
        title={guide.title}
        subtitle={`${fmtDate(locale, guide.createdAt)}${due ? ` · ${t("vm.due", { date: fmtDate(locale, guide.dueDate!) })}` : ""}${guide.isActive ? "" : ` · ${t("vm.tabArchived")}`}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m14"), href: "/visual-merchandising" }, { label: guide.title }]}
        actions={
          isHq && (
            <div className="flex gap-1.5">
              <GuideForm guide={{ id: guide.id, title: guide.title, description: guide.description ?? "", dueDate: due ?? "" }} />
              <ArchiveGuide id={guide.id} active={guide.isActive} />
            </div>
          )
        }
      />

      <Card title={t("vm.guideline")} className="mb-5" action={isHq ? <GuideFiles guideId={guide.id} /> : undefined}>
        {guide.description && <p className="mb-4 whitespace-pre-line text-[14px] leading-relaxed">{guide.description}</p>}
        <AttachmentGallery items={guideFiles.map((f) => ({ id: f.id, filename: f.filename, mime: f.mime }))} empty={t("vm.noFiles")} />
        <p className="mt-3 text-[11.5px] text-faint">{t("vm.downloadHint")}</p>
      </Card>

      {canSubmit && (
        <Card title={t("vm.sendTitle")} className="mb-5">
          <p className="mb-3 text-[12.5px] text-muted">{t("vm.sendHint")}</p>
          <SubmitDisplay guideId={guide.id} stores={stores} />
        </Card>
      )}

      <Card title={t("vm.storeStatus")}>
        {stores.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-muted">{t("common.empty")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {stores.map((st) => {
              const s = latest.get(st.id) ?? null;
              const state = storeState(s, due, today);
              const photos = s ? subFiles.filter((f) => f.entityId === s.id) : [];
              return (
                <li key={st.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{st.name}</span>
                      <span className={`badge ${VM_BADGE[state]}`}>{t(`vm.st.${state}` as never)}</span>
                    </div>
                    {s && isHq && s.status === "SUBMITTED" && <ReviewForm submissionId={s.id} />}
                  </div>
                  {s && (
                    <div className="mt-1 space-y-0.5 text-[12.5px] text-muted">
                      <div className="flex items-center gap-1">
                        <CalendarClock size={12} aria-hidden /> {t("vm.sentAt", { date: fmtDate(locale, s.updatedAt, true) })}
                      </div>
                      {s.note && <div>{t("vm.storeNote")}: {s.note}</div>}
                      {s.reviewNote && (
                        <div className={s.status === "REVISION" ? "text-warn" : "text-pos"}>
                          {t("vm.hqNote")}: {s.reviewNote}
                        </div>
                      )}
                    </div>
                  )}
                  {photos.length > 0 && (
                    <div className="mt-3">
                      <AttachmentGallery items={photos.map((f) => ({ id: f.id, filename: f.filename, mime: f.mime }))} cols="grid-cols-3 sm:grid-cols-4 lg:grid-cols-6" />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
