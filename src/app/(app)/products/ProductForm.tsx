"use client";

import { Pencil, Plus } from "lucide-react";
import { FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createProduct, updateProduct } from "@/app/actions/catalog";

export type ProductValues = {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  brandId: string;
  description: string;
  unitPrice: string;
  status: "ACTIVE" | "INACTIVE" | "DISCONTINUED";
};

export function ProductForm({ product, categories, brands }: { product?: ProductValues; categories: { id: string; name: string }[]; brands: { id: string; name: string }[] }) {
  const { t } = useT();
  return (
    <FormDialog
      title={product ? t("product.edit") : t("product.add")}
      action={product ? updateProduct.bind(null, product.id) : createProduct}
      wide
      trigger={(open) =>
        product ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open} disabled={categories.length === 0} title={categories.length === 0 ? t("product.noCategory") : undefined}>
            <Plus size={16} /> {t("product.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("product.sku")} required error={e.sku}>
            {(p) => <input {...p} name="sku" className="input font-mono uppercase" defaultValue={product?.sku} maxLength={40} autoFocus />}
          </Field>
          <Field label={t("product.category")} required error={e.categoryId}>
            {(p) => (
              <select {...p} name="categoryId" className="input" defaultValue={product?.categoryId ?? ""}>
                <option value="" disabled>
                  —
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("brand.label")} error={e.brandId}>
            {(p) => (
              <select {...p} name="brandId" className="input" defaultValue={product?.brandId ?? ""}>
                <option value="">—</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("product.name")} required error={e.name} className="sm:col-span-2">
            {(p) => <input {...p} name="name" className="input" defaultValue={product?.name} maxLength={160} />}
          </Field>
          <Field label={`${t("product.unitPrice")} (IDR)`} required error={e.unitPrice}>
            {(p) => <input {...p} name="unitPrice" className="input text-right tabular-nums" inputMode="decimal" defaultValue={product?.unitPrice} placeholder="1.250.000" />}
          </Field>
          <Field label={t("common.status")} error={e.status}>
            {(p) => (
              <select {...p} name="status" className="input" defaultValue={product?.status ?? "ACTIVE"}>
                {(["ACTIVE", "INACTIVE", "DISCONTINUED"] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(`product.status${s}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("common.description")} error={e.description} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={3} defaultValue={product?.description} maxLength={1000} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
