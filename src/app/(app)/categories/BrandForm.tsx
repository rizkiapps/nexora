"use client";

import { Pencil, Plus } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createBrand, setBrandActive, updateBrand } from "@/app/actions/catalog";

export type BrandValues = { id: string; name: string; code: string; sortOrder: number };

export function BrandForm({ brand }: { brand?: BrandValues }) {
  const { t } = useT();
  return (
    <FormDialog
      title={brand ? t("brand.edit") : t("brand.add")}
      action={brand ? updateBrand.bind(null, brand.id) : createBrand}
      trigger={(open) =>
        brand ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("brand.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <Field label={t("common.name")} required error={e.name}>
            {(p) => <input {...p} name="name" className="input" defaultValue={brand?.name} maxLength={80} autoFocus />}
          </Field>
          <Field label={t("category.sortOrder")} error={e.sortOrder}>
            {(p) => <input {...p} name="sortOrder" type="number" min={0} className="input" defaultValue={brand?.sortOrder ?? 0} />}
          </Field>
          <Field label={t("common.code")} error={e.code} className="sm:col-span-2">
            {(p) => <input {...p} name="code" className="input uppercase" defaultValue={brand?.code} maxLength={30} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function BrandActiveToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <ConfirmButton
      run={() => setBrandActive(id, !active)}
      label={active ? t("common.deactivate") : t("common.activate")}
      className={active ? "btn btn-sm btn-danger" : "btn btn-sm"}
    />
  );
}
