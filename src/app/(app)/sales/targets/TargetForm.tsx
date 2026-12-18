"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createTarget, deleteTarget, updateTarget } from "@/app/actions/targets";

type Opt = { id: string; name: string };
export type TargetValues = { id: string; storeId: string; month: string; metric: string; scope: string; categoryId: string; staffId: string; value: string };

export function TargetForm({
  target,
  stores,
  categories,
  staffByStore,
  defaults,
}: {
  target?: TargetValues;
  stores: Opt[];
  categories: Opt[];
  staffByStore: Record<string, Opt[]>;
  defaults: { storeId: string; month: string };
}) {
  const { t } = useT();
  const [scope, setScope] = useState(target?.scope ?? "STORE");
  const [storeId, setStoreId] = useState(target?.storeId ?? defaults.storeId);
  return (
    <FormDialog
      title={target ? t("target.edit") : t("target.add")}
      action={target ? updateTarget.bind(null, target.id) : createTarget}
      trigger={(open) =>
        target ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("target.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("sales.store")} required error={e.storeId}>
            {(p) => (
              <select {...p} name="storeId" className="input" value={storeId} onChange={(ev) => setStoreId(ev.target.value)}>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("target.month")} required error={e.month}>
            {(p) => <input {...p} type="month" name="month" className="input" defaultValue={target?.month ?? defaults.month} />}
          </Field>
          <Field label={t("target.metric")} required error={e.metric}>
            {(p) => (
              <select {...p} name="metric" className="input" defaultValue={target?.metric ?? "NET_SALES"}>
                {(["NET_SALES", "UPT", "ATV", "SCR"] as const).map((m) => (
                  <option key={m} value={m}>
                    {t(`target.metric${m}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("target.scope")} required error={e.scope}>
            {(p) => (
              <select {...p} name="scope" className="input" value={scope} onChange={(ev) => setScope(ev.target.value)}>
                {(["STORE", "CATEGORY", "STAFF"] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(`target.scope${s}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {scope === "CATEGORY" && (
            <Field label={t("product.category")} required error={e.categoryId}>
              {(p) => (
                <select {...p} name="categoryId" className="input" defaultValue={target?.categoryId ?? ""}>
                  <option value="">—</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {scope === "STAFF" && (
            <Field label={t("sales.salesperson")} required error={e.staffId}>
              {(p) => (
                <select {...p} name="staffId" className="input" defaultValue={target?.staffId ?? ""}>
                  <option value="">—</option>
                  {(staffByStore[storeId] ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label={t("target.value")} required error={e.value} className={scope === "STORE" ? "sm:col-span-2" : ""}>
            {(p) => <input {...p} name="value" className="input text-right" inputMode="decimal" defaultValue={target?.value} placeholder="1.500.000.000" />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function DeleteTarget({ id }: { id: string }) {
  const { t } = useT();
  return <ConfirmButton run={() => deleteTarget(id)} confirmText={t("target.deleteConfirm")} label={t("target.delete")} className="btn btn-sm btn-danger" />;
}
