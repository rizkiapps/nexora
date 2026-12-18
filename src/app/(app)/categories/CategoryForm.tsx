"use client";

import { Pencil, Plus } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createCategory, setCategoryActive, updateCategory } from "@/app/actions/catalog";

export type CategoryValues = { id: string; name: string; code: string; description: string; sortOrder: number };

export function CategoryForm({ category }: { category?: CategoryValues }) {
  const { t } = useT();
  return (
    <FormDialog
      title={category ? t("category.edit") : t("category.add")}
      action={category ? updateCategory.bind(null, category.id) : createCategory}
      trigger={(open) =>
        category ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("category.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <Field label={t("common.name")} required error={e.name}>
            {(p) => <input {...p} name="name" className="input" defaultValue={category?.name} maxLength={80} autoFocus />}
          </Field>
          <Field label={t("category.sortOrder")} error={e.sortOrder}>
            {(p) => <input {...p} name="sortOrder" type="number" min={0} className="input" defaultValue={category?.sortOrder ?? 0} />}
          </Field>
          <Field label={t("common.code")} error={e.code} className="sm:col-span-2">
            {(p) => <input {...p} name="code" className="input uppercase" defaultValue={category?.code} maxLength={30} />}
          </Field>
          <Field label={t("common.description")} error={e.description} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={2} defaultValue={category?.description} maxLength={300} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function CategoryActiveToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <ConfirmButton
      run={() => setCategoryActive(id, !active)}
      label={active ? t("common.deactivate") : t("common.activate")}
      className={active ? "btn btn-sm btn-danger" : "btn btn-sm"}
    />
  );
}
