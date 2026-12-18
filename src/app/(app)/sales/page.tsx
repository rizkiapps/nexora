import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate, fmtMoney } from "@/lib/i18n";
import { dateFromIso, isoDate } from "@/lib/dates";
import { PageHeader } from "@/components/ui/PageHeader";
import { DemoBadge, EmptyState } from "@/components/ui/States";
import { SearchBox, UrlDate, UrlSelect } from "@/components/ui/SearchBox";
import { SalesTabs } from "./SalesTabs";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Sales Management" };
const PAGE = 50;

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const user = await requirePermission("sales", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const q = str("q")?.trim();
  const product = str("product")?.trim();
  const from = str("from") && isoDate(str("from")!) ? str("from")! : undefined;
  const to = str("to") && isoDate(str("to")!) ? str("to")! : undefined;
  const status = str("status") === "VOID" ? "VOID" : str("status") === "all" ? undefined : "COMPLETED";
  const page = Math.max(1, Number(sp.page) || 1);
  const storeFilter = await storeIdFilter();

  const [stores, staff, categories] = await Promise.all([
    db.store.findMany({ where: { id: storeFilter }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.staff.findMany({
      where: storeFilter ? { assignments: { some: { storeId: storeFilter } } } : {},
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    db.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);

  const storeId = str("store");
  const where: Prisma.TransactionWhereInput = {
    AND: [
      { storeId: storeFilter },
      storeId ? { storeId } : {},
      { status },
      from || to ? { date: { gte: from ? dateFromIso(from) : undefined, lte: to ? dateFromIso(to) : undefined } } : {},
      str("salesperson") ? { salespersonId: str("salesperson") } : {},
      str("category") ? { items: { some: { categoryId: str("category") } } } : {},
      product ? { items: { some: { OR: [{ sku: { contains: product, mode: "insensitive" } }, { productName: { contains: product, mode: "insensitive" } }] } } } : {},
      q ? { invoiceNo: { contains: q, mode: "insensitive" } } : {},
    ],
  };

  const [rows, count, sum] = await Promise.all([
    db.transaction.findMany({
      where,
      include: { store: { select: { name: true } }, salesperson: { select: { fullName: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
    }),
    db.transaction.count({ where }),
    // Summary always excludes voided invoices, whatever the status filter.
    db.transaction.aggregate({ where: { AND: [where, { status: "COMPLETED" }] }, _sum: { netTotal: true, units: true }, _count: true }),
  ]);
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "page") u.set(k, v);
    u.set("page", String(p));
    return `/sales?${u}`;
  };

  return (
    <>
      <PageHeader
        num="02"
        title={t("nav.m02")}
        subtitle={t("sales.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m02") }]}
        actions={
          can(user, "sales", "create") && (
            <Link href="/sales/new" className="btn btn-primary">
              <Plus size={16} /> {t("sales.new")}
            </Link>
          )
        }
      />
      <SalesTabs current="transactions" t={t} show={{ traffic: can(user, "traffic", "view"), targets: can(user, "target", "view") }} />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-xl sm:grid-cols-3">
        {[
          [t("sales.invoices"), sum._count.toLocaleString(locale === "en" ? "en-GB" : "id-ID")],
          [t("sales.units"), (sum._sum.units ?? 0).toLocaleString(locale === "en" ? "en-GB" : "id-ID")],
          [t("sales.net"), fmtMoney(locale, sum._sum.netTotal?.toString() ?? 0)],
        ].map(([k, v], i) => (
          // On phones the net-sales tile takes the full row so a full rupiah amount fits.
          <div key={k} className={`glass min-w-0 rounded-xl px-4 py-3 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k}</div>
            <div className="mt-0.5 break-words text-[16px] font-bold tabular-nums">{v}</div>
          </div>
        ))}
        <p className="col-span-2 -mt-1 text-[11.5px] text-faint sm:col-span-3">{t("sales.summary")}</p>
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchBox placeholder={t("sales.invoiceNo")} />
          <SearchBox placeholder={`${t("product.sku")} / ${t("product.name")}`} param="product" />
          <UrlSelect param="store" label={t("sales.store")} options={[{ value: "", label: `${t("sales.store")}: ${t("common.all")}` }, ...stores.map((s) => ({ value: s.id, label: s.name }))]} />
          <UrlSelect param="salesperson" label={t("sales.salesperson")} options={[{ value: "", label: `${t("sales.salesperson")}: ${t("common.all")}` }, ...staff.map((s) => ({ value: s.id, label: s.fullName }))]} />
          <UrlSelect param="category" label={t("product.category")} options={[{ value: "", label: `${t("product.category")}: ${t("common.all")}` }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
          <UrlSelect
            param="status"
            label={t("sales.status")}
            options={[
              { value: "", label: t("sales.statusCOMPLETED") },
              { value: "VOID", label: t("sales.statusVOID") },
              { value: "all", label: t("common.all") },
            ]}
          />
          <UrlDate param="from" label={t("sales.filterFrom")} />
          <UrlDate param="to" label={t("sales.filterTo")} />
          <span className="ml-auto text-[12px] text-muted">
            {t("common.total")}: {count}
          </span>
        </div>
        {rows.length === 0 ? (
          <EmptyState title={t("common.empty")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("sales.date")}</th>
                  <th>{t("sales.invoiceNo")}</th>
                  <th>{t("sales.store")}</th>
                  <th>{t("sales.salesperson")}</th>
                  <th className="num">{t("sales.units")}</th>
                  <th className="num">{t("sales.discount")}</th>
                  <th className="num">{t("sales.net")}</th>
                  <th>{t("sales.status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{fmtDate(locale, r.date)}</td>
                    <td>
                      <Link href={`/sales/${r.id}`} className="font-mono font-semibold hover:text-sapphire hover:underline">
                        {r.invoiceNo}
                      </Link>{" "}
                      {r.isDemo && <DemoBadge />}
                    </td>
                    <td>{r.store.name}</td>
                    <td>{r.salesperson.fullName}</td>
                    <td className="num">{r.units}</td>
                    <td className="num text-muted">{Number(r.discountTotal) ? fmtMoney(locale, r.discountTotal.toString()) : "—"}</td>
                    <td className={`num font-semibold ${r.status === "VOID" ? "text-faint line-through" : ""}`}>{fmtMoney(locale, r.netTotal.toString())}</td>
                    <td>
                      <span className={`badge ${r.status === "VOID" ? "badge-neg" : "badge-pos"}`}>{t(`sales.status${r.status}`)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-line p-3 text-[12.5px]">
            {page > 1 && <Link className="btn btn-sm" href={link(page - 1)}>‹</Link>}
            <span className="text-muted">{page} / {pages}</span>
            {page < pages && <Link className="btn btn-sm" href={link(page + 1)}>›</Link>}
          </div>
        )}
      </div>
    </>
  );
}
