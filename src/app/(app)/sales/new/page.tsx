import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { SaleForm } from "../SaleForm";
import { getSaleFormData } from "../form-data";

export const metadata: Metadata = { title: "New transaction" };

export default async function NewSalePage() {
  await requirePermission("sales", "create");
  const { t } = await getT();
  const data = await getSaleFormData();
  return (
    <>
      <PageHeader
        num="02"
        title={t("sales.new")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m02"), href: "/sales" }, { label: t("sales.new") }]}
      />
      <SaleForm data={data} />
    </>
  );
}
