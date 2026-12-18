import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { db } from "@/lib/db";
import { can, getAccessibleStoreIds, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate, fmtMoney } from "@/lib/i18n";
import { countryName } from "@/lib/countries";
import { PageHeader } from "@/components/ui/PageHeader";
import { DemoBadge } from "@/components/ui/States";
import { VoidButton } from "./VoidButton";

export const metadata = { title: "Transaction" };

export default async function SaleDetailPage({ params }: PageProps<"/sales/[id]">) {
  const user = await requirePermission("sales", "view");
  const { id } = await params;
  const { t, locale } = await getT();
  const sale = await db.transaction.findUnique({
    where: { id },
    include: { store: true, salesperson: true, customer: true, items: { orderBy: { lineNo: "asc" }, include: { category: true } } },
  });
  const ids = await getAccessibleStoreIds();
  if (!sale || (ids !== "ALL" && !ids.includes(sale.storeId))) notFound();

  const history = await db.auditLog.findMany({
    where: { entity: "transaction", entityId: id },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const isVoid = sale.status === "VOID";
  const money = (v: { toString(): string }) => fmtMoney(locale, v.toString());

  const info: [string, React.ReactNode][] = [
    [t("sales.store"), <Link key="s" href={`/stores/${sale.storeId}`} className="hover:underline">{sale.store.name}</Link>],
    [t("sales.date"), fmtDate(locale, sale.date)],
    [t("sales.salesperson"), <Link key="p" href={`/staff/${sale.salespersonId}`} className="hover:underline">{sale.salesperson.fullName}</Link>],
    [t("sales.customer"), [sale.customer?.name, sale.customerCity, countryName(sale.customerCountry, locale), sale.customerType ? t(`cust.${sale.customerType}` as never) : null].filter(Boolean).join(" · ") || "—"],
  ];

  return (
    <>
      <PageHeader
        num="02"
        title={`${t("sales.invoiceNo")} ${sale.invoiceNo}`}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m02"), href: "/sales" }, { label: sale.invoiceNo }]}
        actions={
          <>
            {sale.isDemo && <DemoBadge />}
            <span className={`badge ${isVoid ? "badge-neg" : "badge-pos"}`}>{t(`sales.status${sale.status}`)}</span>
            {!isVoid && can(user, "sales", "edit") && (
              <Link href={`/sales/${id}/edit`} className="btn">
                <Pencil size={14} /> {t("common.edit")}
              </Link>
            )}
            {!isVoid && can(user, "sales", "approve") && <VoidButton id={id} />}
          </>
        }
      />

      {isVoid && (
        <div className="mb-5 rounded-xl border border-neg/30 bg-neg-soft p-4 text-[13px]">
          <span className="font-semibold text-neg">{t("sales.statusVOID")}</span> · {fmtDate(locale, sale.voidedAt, true)} — {sale.voidReason}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_300px]">
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>SKU</th>
                  <th>{t("product.name")}</th>
                  <th>{t("product.category")}</th>
                  <th className="num">{t("sales.qty")}</th>
                  <th className="num">{t("sales.unitPrice")}</th>
                  <th className="num">{t("sales.gross")}</th>
                  <th className="num">{t("sales.discount")}</th>
                  <th className="num">{t("sales.net")}</th>
                </tr>
              </thead>
              <tbody>
                {sale.items.map((i) => (
                  <tr key={i.id}>
                    <td className="text-muted">{i.lineNo}</td>
                    <td className="font-mono text-[12.5px]">{i.sku}</td>
                    <td>{i.productName}</td>
                    <td className="text-muted">{i.category.name}</td>
                    <td className="num">{i.quantity}</td>
                    <td className="num">{money(i.unitPrice)}</td>
                    <td className="num">{money(i.gross)}</td>
                    <td className="num">{Number(i.discount) ? `−${money(i.discount)}` : "—"}</td>
                    <td className="num font-semibold">{money(i.net)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={4} className="text-right text-muted">{t("common.total")}</td>
                  <td className="num">{sale.units}</td>
                  <td />
                  <td className="num">{money(sale.grossTotal)}</td>
                  <td className="num">{Number(sale.discountTotal) ? `−${money(sale.discountTotal)}` : "—"}</td>
                  <td className={`num text-[15px] ${isVoid ? "text-faint line-through" : "text-gold"}`}>{money(sale.netTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="space-y-5">
          <div className="panel p-5">
            <dl className="space-y-3 text-[13.5px]">
              {info.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{k}</dt>
                  <dd className="mt-0.5">{v}</dd>
                </div>
              ))}
              {sale.notes && (
                <div>
                  <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("sales.notes")}</dt>
                  <dd className="mt-0.5 whitespace-pre-line">{sale.notes}</dd>
                </div>
              )}
            </dl>
          </div>
          <div className="panel p-5">
            <div className="mb-3 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">{t("sales.history")}</div>
            <ol className="space-y-2 text-[12.5px]">
              {history.map((h) => (
                <li key={h.id} className="flex items-baseline gap-2">
                  <span className={`badge ${h.action === "VOID" ? "badge-neg" : h.action === "CREATE" ? "badge-pos" : "badge-gold"}`}>{h.action}</span>
                  <span>
                    {h.user?.name ?? t("audit.system")} · <span className="text-muted">{fmtDate(locale, h.createdAt, true)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </>
  );
}
