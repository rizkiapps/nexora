import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, EmptyState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { CategoryAnalytics } from "./CategoryAnalytics";
import { CategoryActiveToggle, CategoryForm } from "./CategoryForm";

export const metadata: Metadata = { title: "Category Management" };

export default async function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  const user = await requirePermission("category", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const tab = sp.tab === "analytics" ? "analytics" : "master";

  const tabs = (
    <Tabs
      base="/categories"
      current={tab}
      tabs={[
        { key: "master", label: t("tab.master") },
        { key: "analytics", label: t("tab.analytics") },
      ]}
    />
  );
  const header = (
    <PageHeader
      num="05"
      title={t("nav.m05")}
      subtitle={t("category.subtitle")}
      crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m05") }]}
      actions={tab === "master" && can(user, "category", "create") && <CategoryForm />}
    />
  );

  if (tab === "analytics") {
    return (
      <>
        {header}
        {tabs}
        <CategoryAnalytics sp={sp} t={t} locale={locale} />
      </>
    );
  }

  const categories = await db.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
  const canEdit = can(user, "category", "edit");
  const canToggle = can(user, "category", "delete");

  return (
    <>
      {header}
      {tabs}
      <div className="panel overflow-hidden">
        {categories.length === 0 ? (
          <EmptyState title={t("common.empty")} hint={t("common.emptyHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="num">{t("category.sortOrder")}</th>
                  <th>{t("common.code")}</th>
                  <th>{t("common.name")}</th>
                  <th>{t("common.description")}</th>
                  <th className="num">{t("category.productCount")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="num text-muted">{c.sortOrder}</td>
                    <td className="font-mono text-[12.5px] text-muted">{c.code}</td>
                    <td className="font-semibold">{c.name}</td>
                    <td className="wrap text-muted">{c.description ?? "—"}</td>
                    <td className="num">{c._count.products}</td>
                    <td>
                      <ActiveBadge active={c.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {canEdit && (
                          <CategoryForm
                            category={{ id: c.id, name: c.name, code: c.code, description: c.description ?? "", sortOrder: c.sortOrder }}
                          />
                        )}
                        {canToggle && <CategoryActiveToggle id={c.id} active={c.isActive} />}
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
