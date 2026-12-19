import Link from "next/link";
import type { Metadata } from "next";
import { CalendarClock, Images } from "lucide-react";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { todayInTz, isoFromDate } from "@/lib/dates";
import { storeState, summarize, VM_BADGE, type VmState } from "@/lib/vm-rules";
import { daysBetween } from "@/lib/kpi/periods";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { GuideForm } from "./VmForms";

export const metadata: Metadata = { title: "Visual Merchandising" };

export default async function VmPage({ searchParams }: PageProps<"/visual-merchandising">) {
  const user = await requirePermission("visual_merchandising", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const archived = sp.tab === "archived";
  const today = todayInTz((await getSettings())["business.timezone"]);
  const stores = await db.store.findMany({ where: { id: await storeIdFilter(), isActive: true }, select: { id: true } });
  const storeIds = stores.map((s) => s.id);
  const guides = await db.vmGuide.findMany({
    where: { isActive: !archived },
    orderBy: { createdAt: "desc" },
    include: { submissions: { where: { storeId: { in: storeIds } }, orderBy: { createdAt: "desc" }, select: { storeId: true, status: true } } },
  });
  const covers = await db.attachment.findMany({
    where: { entity: "vm_guide", entityId: { in: guides.map((g) => g.id) }, mime: { startsWith: "image/" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, entityId: true },
  });
  const coverOf = new Map<string, string>();
  for (const c of covers) if (!coverOf.has(c.entityId)) coverOf.set(c.entityId, c.id);
  const files = await db.attachment.groupBy({ by: ["entityId"], where: { entity: "vm_guide", entityId: { in: guides.map((g) => g.id) } }, _count: true });
  const fileCount = new Map(files.map((f) => [f.entityId, f._count]));

  return (
    <>
      <PageHeader
        num="14"
        title={t("nav.m14")}
        subtitle={t("vm.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m14") }]}
        actions={can(user, "visual_merchandising", "approve") && <GuideForm />}
      />
      <Tabs
        base="/visual-merchandising"
        current={archived ? "archived" : "active"}
        tabs={[
          { key: "active", label: t("vm.tabActive") },
          { key: "archived", label: t("vm.tabArchived") },
        ]}
      />
      {guides.length === 0 ? (
        <div className="panel">
          <EmptyState title={t("vm.none")} hint={can(user, "visual_merchandising", "approve") ? t("vm.noneHint") : undefined} />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {guides.map((g) => {
            const latest = new Map<string, { status: "SUBMITTED" | "APPROVED" | "REVISION" }>();
            for (const s of g.submissions) if (!latest.has(s.storeId)) latest.set(s.storeId, s);
            const due = g.dueDate ? isoFromDate(g.dueDate) : null;
            const states = storeIds.map((id) => storeState(latest.get(id) ?? null, due, today));
            const sum = summarize(states);
            const isNew = daysBetween({ from: isoFromDate(g.createdAt), to: today }) <= 14;
            const cover = coverOf.get(g.id);
            return (
              <li key={g.id} className="panel overflow-hidden">
                <Link href={`/visual-merchandising/${g.id}`} className="block">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/attachments/${cover}`} alt={g.title} loading="lazy" className="aspect-[16/9] w-full object-cover" />
                  ) : (
                    <div className="grid aspect-[16/9] w-full place-items-center bg-panel-2 text-muted">
                      <Images size={36} aria-hidden />
                    </div>
                  )}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-[15px] font-semibold leading-snug">{g.title}</h2>
                      {isNew && <span className="badge badge-gold shrink-0">{t("vm.new")}</span>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-muted">
                      <span>{fmtDate(locale, g.createdAt)}</span>
                      {due && (
                        <span className={`inline-flex items-center gap-1 ${today > due ? "text-neg" : ""}`}>
                          <CalendarClock size={12} aria-hidden /> {t("vm.due", { date: fmtDate(locale, g.dueDate!) })}
                        </span>
                      )}
                      <span>{t("vm.files", { n: fileCount.get(g.id) ?? 0 })}</span>
                    </div>
                    {storeIds.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(["APPROVED", "SUBMITTED", "REVISION", "OVERDUE", "PENDING"] as VmState[])
                          .filter((s) => sum[s] > 0)
                          .map((s) => (
                            <span key={s} className={`badge ${VM_BADGE[s]}`}>
                              {t(`vm.st.${s}` as never)}: {sum[s]}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
