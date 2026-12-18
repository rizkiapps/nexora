"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createStore, updateStore } from "@/app/actions/stores";

export type StoreFormValues = {
  id: string;
  name: string;
  code: string;
  regionId: string;
  city: string;
  address: string;
  phone: string;
  openingDate: string;
  closingDate: string;
};

export function StoreForm({ store, regions }: { store?: StoreFormValues; regions: { id: string; name: string }[] }) {
  const { t } = useT();
  const [newRegion, setNewRegion] = useState(false);
  const action = store ? updateStore.bind(null, store.id) : createStore;

  return (
    <FormDialog
      title={store ? t("store.edit") : t("store.add")}
      action={action}
      wide
      trigger={(open) =>
        store ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("store.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("store.name")} required error={e.name} className="sm:col-span-2">
            {(p) => <input {...p} name="name" className="input" defaultValue={store?.name} maxLength={120} autoFocus />}
          </Field>
          <Field label={t("store.code")} hint={store ? undefined : t("store.codeHint")} error={e.code}>
            {(p) => <input {...p} name="code" className="input uppercase" defaultValue={store?.code} maxLength={20} />}
          </Field>
          <Field label={t("store.region")} error={e.regionId}>
            {(p) =>
              newRegion ? (
                <div className="flex gap-2">
                  <input {...p} name="newRegion" className="input" placeholder={t("store.newRegion")} maxLength={80} />
                  <button type="button" className="btn" onClick={() => setNewRegion(false)}>
                    {t("common.cancel")}
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <select {...p} name="regionId" className="input" defaultValue={store?.regionId ?? ""}>
                    <option value="">—</option>
                    {regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-icon" title={t("store.newRegion")} onClick={() => setNewRegion(true)}>
                    <Plus size={15} />
                  </button>
                </div>
              )
            }
          </Field>
          <Field label={t("store.city")} error={e.city}>
            {(p) => <input {...p} name="city" className="input" defaultValue={store?.city} maxLength={80} />}
          </Field>
          <Field label={t("store.phone")} error={e.phone}>
            {(p) => <input {...p} name="phone" className="input" defaultValue={store?.phone} maxLength={40} inputMode="tel" />}
          </Field>
          <Field label={t("store.address")} error={e.address} className="sm:col-span-2">
            {(p) => <textarea {...p} name="address" className="input" defaultValue={store?.address} maxLength={300} rows={2} />}
          </Field>
          <Field label={t("store.openingDate")} hint={t("store.openingHint")} error={e.openingDate}>
            {(p) => <input {...p} type="date" name="openingDate" className="input" defaultValue={store?.openingDate} />}
          </Field>
          <Field label={t("store.closingDate")} error={e.closingDate}>
            {(p) => <input {...p} type="date" name="closingDate" className="input" defaultValue={store?.closingDate} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
