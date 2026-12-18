import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getAccessibleStoreIds, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { isoFromDate } from "@/lib/dates";
import { PageHeader } from "@/components/ui/PageHeader";
import { SaleForm } from "../../SaleForm";
import { getSaleFormData } from "../../form-data";

export default async function EditSalePage({ params }: PageProps<"/sales/[id]/edit">) {
  await requirePermission("sales", "edit");
  const { id } = await params;
  const { t } = await getT();
  const sale = await db.transaction.findUnique({ where: { id }, include: { items: { orderBy: { lineNo: "asc" } }, customer: true } });
  const ids = await getAccessibleStoreIds();
  if (!sale || (ids !== "ALL" && !ids.includes(sale.storeId))) notFound();
  if (sale.status === "VOID") redirect(`/sales/${id}`);

  const data = await getSaleFormData(sale.storeId, sale.items.map((i) => i.productId));
  return (
    <>
      <PageHeader
        num="02"
        title={`${t("sales.edit")} · ${sale.invoiceNo}`}
        crumbs={[
          { label: t("nav.home"), href: "/" },
          { label: t("nav.m02"), href: "/sales" },
          { label: sale.invoiceNo, href: `/sales/${id}` },
          { label: t("common.edit") },
        ]}
      />
      <SaleForm
        data={data}
        initial={{
          id: sale.id,
          storeId: sale.storeId,
          date: isoFromDate(sale.date),
          invoiceNo: sale.invoiceNo,
          salespersonId: sale.salespersonId,
          customer: {
            country: sale.customerCountry ?? "",
            city: sale.customerCity ?? "",
            type: sale.customerType ?? "",
            name: sale.customer?.name ?? "",
            phone: sale.customer?.phone ?? "",
          },
          notes: sale.notes ?? "",
          items: sale.items.map((i) => ({
            productId: i.productId,
            sku: i.sku,
            quantity: String(i.quantity),
            unitPrice: i.unitPrice.toString(),
            discount: Number(i.discount) ? i.discount.toString() : "",
          })),
        }}
      />
    </>
  );
}
