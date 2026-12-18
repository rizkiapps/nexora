import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { labelOr } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, EmptyState } from "@/components/ui/States";
import { CriterionForm, CriterionToggle } from "../PeopleForms";

export const metadata: Metadata = { title: "Assessment criteria" };

export default async function CriteriaPage() {
  await requirePermission("people_development", "approve");
  const { t } = await getT();
  const criteria = await db.assessmentCriterion.findMany({ orderBy: [{ isActive: "desc" }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }] });
  return (
    <>
      <PageHeader
        num="08"
        title={t("people.criteria")}
        subtitle={t("people.criteriaSubtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m08"), href: "/people" }, { label: t("people.criteria") }]}
        actions={<CriterionForm />}
      />
      <div className="panel overflow-hidden">
        {criteria.length === 0 ? (
          <EmptyState title={t("common.empty")} hint={t("common.emptyHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("people.area")}</th>
                  <th>{t("common.name")}</th>
                  <th>{t("common.description")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {criteria.map((c) => (
                  <tr key={c.id}>
                    <td className="text-[12.5px] text-muted">{labelOr(t, `area.${c.area}`, c.area)}</td>
                    <td className="font-semibold">{c.name}</td>
                    <td className="wrap text-muted">{c.description ?? "—"}</td>
                    <td>
                      <ActiveBadge active={c.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        <CriterionForm criterion={c} />
                        <CriterionToggle id={c.id} active={c.isActive} />
                      </div>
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
