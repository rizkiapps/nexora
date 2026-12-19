import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, getAccessibleStoreIds, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActiveBadge, EmptyState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { CategoryAnalytics } from "./CategoryAnalytics";
import { CategoryActiveToggle, CategoryForm } from "./CategoryForm";
import { BrandActiveToggle, BrandForm } from "./BrandForm";
import { HistoryGrid, HistoryImport } from "./HistoryGrid";
import { UrlSelect } from "@/components/ui/SearchBox";
import { getSettings } from "@/lib/settings";
import { todayInTz } from "@/lib/dates";

export const metadata: Metadata = { title: "Category Management" };

export default async function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  const user = await requirePermission("category", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const TABS = ["master", "brands", "analytics", "history"] as const;
  const tab = (TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as (typeof TABS)[number]) : "master";

  const tabs = (
    <Tabs
      base="/categories"
      current={tab}
      tabs={[
        { key: "master", label: t("tab.master") },
        { key: "brands", label: t("tab.brands") },
        { key: "analytics", label: t("tab.analytics") },
        { key: "history", label: t("tab.history") },
      ]}
    />
  );
  const header = (
    <PageHeader
      num="05"
      title={t("nav.m05")}
      subtitle={t("category.subtitle")}
      crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m05") }]}
      actions={can(user, "category", "create") && (tab === "master" ? <CategoryForm /> : tab === "brands" ? <BrandForm /> : null)}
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

  if (tab === "brands") {
    const brands = await db.brand.findMany({ include: { _count: { select: { products: true } } }, orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }] });
    const unbranded = await db.product.count({ where: { brandId: null } });
    return (
      <>
        {header}
        {tabs}
        <p className="mb-3 text-[12.5px] text-muted">{t("brand.subtitle")}</p>
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="num">{t("category.sortOrder")}</th>
                  <th>{t("common.code")}</th>
                  <th>{t("common.name")}</th>
                  <th className="num">{t("category.productCount")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {brands.map((b) => (
                  <tr key={b.id}>
                    <td className="num text-muted">{b.sortOrder}</td>
                    <td className="font-mono text-[12.5px] text-muted">{b.code}</td>
                    <td className="font-semibold">{b.name}</td>
                    <td className="num">{b._count.products}</td>
                    <td>
                      <ActiveBadge active={b.isActive} labels={{ on: t("common.active"), off: t("common.inactive") }} />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {can(user, "category", "edit") && <BrandForm brand={{ id: b.id, name: b.name, code: b.code, sortOrder: b.sortOrder }} />}
                        {can(user, "category", "delete") && <BrandActiveToggle id={b.id} active={b.isActive} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {unbranded > 0 && <p className="mt-3 text-[12px] text-muted">{t("brand.unbranded", { n: unbranded })}</p>}
      </>
    );
  }

  if (tab === "history") {
    const access = await getAccessibleStoreIds();
    const [stores, categories, settings] = await Promise.all([
      db.store.findMany({ where: access === "ALL" ? {} : { id: { in: access } }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
      db.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
      getSettings(),
    ]);
    const today = todayInTz(settings["business.timezone"]);
    const thisYear = Number(today.slice(0, 4));
    const yParam = Number(sp.year);
    const year = Number.isInteger(yParam) && yParam >= thisYear - 5 && yParam <= thisYear ? yParam : thisYear - 1;
    const storeId = typeof sp.store === "string" && stores.some((x) => x.id === sp.store) ? sp.store : stores[0]?.id;
    const canEditHistory = can(user, "target", "edit");
    const mfmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`).filter((m) => m.slice(0, 7) <= today.slice(0, 7));
    const saved = storeId
      ? await db.salesHistory.findMany({ where: { storeId, month: { gte: new Date(`${year}-01-01T00:00:00Z`), lte: new Date(`${year}-12-01T00:00:00Z`) } } })
      : [];
    const initial = Object.fromEntries(saved.map((h) => [`${h.month.toISOString().slice(0, 10)}|${h.categoryId}`, String(Math.round(Number(h.netSales)))]));
    return (
      <>
        {header}
        {tabs}
        <p className="mb-3 text-[12.5px] text-muted">{t("history.subtitle")}</p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <UrlSelect param="store" label={t("sales.store")} options={stores.map((x) => ({ value: x.id, label: `${x.name} (${x.code})` }))} />
          <UrlSelect param="year" label={t("history.year")} fallback={String(year)} options={Array.from({ length: 6 }, (_, i) => String(thisYear - i)).map((y) => ({ value: y, label: y }))} />
        </div>
        <HistoryImport year={year} canEdit={canEditHistory} />
        {!storeId ? (
          <div className="panel">
            <EmptyState title={t("common.empty")} />
          </div>
        ) : (
          <HistoryGrid
            key={`${storeId}-${year}`}
            storeId={storeId}
            year={year}
            months={months}
            categories={categories}
            initial={initial}
            canEdit={canEditHistory}
            monthLabels={Object.fromEntries(months.map((m) => [m, mfmt.format(new Date(`${m}T00:00:00Z`))]))}
          />
        )}
        <p className="mt-3 text-[12px] text-muted">{t("history.rule")}</p>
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
