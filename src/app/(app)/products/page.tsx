import type { Metadata } from "next";
import { db } from "@/lib/db";
import type { ProductStatus } from "@/generated/prisma/client";
import { can, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { DemoBadge, EmptyState } from "@/components/ui/States";
import { SearchBox, UrlSelect } from "@/components/ui/SearchBox";
import { Tabs } from "@/components/ui/Tabs";
import { ProductAnalytics } from "./ProductAnalytics";
import { ProductForm } from "./ProductForm";

export const metadata: Metadata = { title: "Product Intelligence" };

const PAGE = 50;
const STATUS_BADGE = { ACTIVE: "badge-pos", INACTIVE: "badge-muted", DISCONTINUED: "badge-warn" } as const;

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const user = await requirePermission("product", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const tab = sp.tab === "analytics" ? "analytics" : "master";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const cat = typeof sp.cat === "string" && sp.cat ? sp.cat : undefined;
  const brand = typeof sp.brand === "string" && sp.brand ? sp.brand : undefined;
  const status: ProductStatus | undefined =
    sp.status === "INACTIVE" || sp.status === "DISCONTINUED" ? sp.status : sp.status === "all" ? undefined : "ACTIVE";
  const page = Math.max(1, Number(sp.page) || 1);

  const [categories, brands] = await Promise.all([
    db.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.brand.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const header = (
    <PageHeader
      num="06"
      title={t("nav.m06")}
      subtitle={t("product.subtitle")}
      crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m06") }]}
      actions={tab === "master" && can(user, "product", "create") && <ProductForm categories={categories} brands={brands} />}
    />
  );
  const tabs = (
    <Tabs
      base="/products"
      current={tab}
      tabs={[
        { key: "master", label: t("tab.master") },
        { key: "analytics", label: t("tab.analytics") },
      ]}
    />
  );
  if (tab === "analytics") {
    return (
      <>
        {header}
        {tabs}
        <ProductAnalytics sp={sp} t={t} locale={locale} />
      </>
    );
  }

  const where = {
    status,
    categoryId: cat,
    brandId: brand === "none" ? null : brand,
    ...(q ? { OR: [{ sku: { contains: q, mode: "insensitive" as const } }, { name: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
  const [products, total] = await Promise.all([
    db.product.findMany({ where, include: { category: true, brand: { select: { name: true } } }, orderBy: [{ category: { sortOrder: "asc" } }, { sku: "asc" }], skip: (page - 1) * PAGE, take: PAGE }),
    db.product.count({ where }),
  ]);
  const canEdit = can(user, "product", "edit");
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "page") u.set(k, v);
    u.set("page", String(p));
    return `/products?${u}`;
  };

  return (
    <>
      {header}
      {tabs}
      {products.some((p) => p.isDemo) && (
        <p className="mb-3 text-[12px] text-muted">
          <DemoBadge /> {t("common.demoBanner")}
        </p>
      )}
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchBox placeholder={`${t("product.sku")} / ${t("product.name")}`} />
          <UrlSelect
            param="cat"
            label={t("product.category")}
            options={[{ value: "", label: `${t("product.category")}: ${t("common.all")}` }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
          />
          <UrlSelect
            param="brand"
            label={t("brand.label")}
            options={[{ value: "", label: `${t("brand.label")}: ${t("common.all")}` }, ...brands.map((b) => ({ value: b.id, label: b.name })), { value: "none", label: t("brand.none") }]}
          />
          <UrlSelect
            param="status"
            label={t("common.status")}
            options={[
              { value: "", label: t("product.statusACTIVE") },
              { value: "INACTIVE", label: t("product.statusINACTIVE") },
              { value: "DISCONTINUED", label: t("product.statusDISCONTINUED") },
              { value: "all", label: t("common.all") },
            ]}
          />
          <span className="ml-auto text-[12px] text-muted">
            {t("common.total")}: {total}
          </span>
        </div>
        {categories.length === 0 ? (
          <EmptyState title={t("product.noCategory")} />
        ) : products.length === 0 ? (
          <EmptyState title={q ? t("common.noResults") : t("common.empty")} hint={q ? undefined : t("common.emptyHint")} search={!!q} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("product.sku")}</th>
                  <th>{t("product.name")}</th>
                  <th>{t("product.category")}</th>
                  <th>{t("brand.label")}</th>
                  <th className="num">{t("product.unitPrice")}</th>
                  <th>{t("common.status")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-[12.5px]">{p.sku}</td>
                    <td>
                      <span className="font-semibold">{p.name}</span> {p.isDemo && <DemoBadge />}
                    </td>
                    <td>{p.category.name}</td>
                    <td className="text-muted">{p.brand?.name ?? "—"}</td>
                    <td className="num">{fmtMoney(locale, p.unitPrice.toString())}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGE[p.status]}`}>{t(`product.status${p.status}`)}</span>
                    </td>
                    <td>
                      <div className="flex justify-end">
                        {canEdit && (
                          <ProductForm
                            categories={categories}
                            brands={brands}
                            product={{
                              id: p.id,
                              sku: p.sku,
                              name: p.name,
                              categoryId: p.categoryId,
                              brandId: p.brandId ?? "",
                              description: p.description ?? "",
                              unitPrice: p.unitPrice.toString(),
                              status: p.status,
                            }}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-line p-3 text-[12.5px]">
            {page > 1 && <a className="btn btn-sm" href={qs(page - 1)}>‹</a>}
            <span className="text-muted">
              {page} / {pages}
            </span>
            {page < pages && <a className="btn btn-sm" href={qs(page + 1)}>›</a>}
          </div>
        )}
      </div>
    </>
  );
}
