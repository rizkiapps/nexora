"use client";

import { ClipboardList, PackagePlus, SlidersHorizontal } from "lucide-react";
import { FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { recordMovement, savePolicy, stockCount } from "@/app/actions/inventory";

const today = () => new Date().toISOString().slice(0, 10);
type P = { storeId: string; productId: string; label: string };

export function MovementForm({ storeId, productId, label, tracked }: P & { tracked: boolean }) {
  const { t } = useT();
  return (
    <FormDialog
      title={`${t("inv.movement")} · ${label}`}
      action={recordMovement}
      trigger={(open) => (
        <button type="button" className="btn btn-sm" onClick={open} title={t("inv.movement")} aria-label={`${t("inv.movement")} ${label}`}>
          <PackagePlus size={14} />
        </button>
      )}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="storeId" value={storeId} />
          <input type="hidden" name="productId" value={productId} />
          <Field label={t("people.type")} required error={e.type} hint={tracked ? undefined : t("inv.firstOpening")}>
            {(p) => (
              <select {...p} name="type" className="input" defaultValue={tracked ? "IN" : "OPENING"}>
                {(tracked ? ["IN", "TRANSFER_IN", "OUT", "TRANSFER_OUT"] : ["OPENING"]).map((x) => (
                  <option key={x} value={x}>
                    {t(`mv.${x}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("inv.qty")} required error={e.quantity}>{(p) => <input {...p} name="quantity" inputMode="numeric" className="input text-right" autoFocus />}</Field>
          <Field label={t("people.date")} required error={e.date}>{(p) => <input {...p} type="date" name="date" className="input" defaultValue={today()} max={today()} />}</Field>
          <Field label={t("inv.reference")}>{(p) => <input {...p} name="reference" className="input" maxLength={80} placeholder="DO / GRN no." />}</Field>
          <Field label={t("staff.note")} className="sm:col-span-2">{(p) => <input {...p} name="note" className="input" maxLength={300} />}</Field>
        </div>
      )}
    </FormDialog>
  );
}

export function CountForm({ storeId, productId, label, onHand }: P & { onHand: number }) {
  const { t } = useT();
  return (
    <FormDialog
      title={`${t("inv.count")} · ${label}`}
      action={stockCount}
      trigger={(open) => (
        <button type="button" className="btn btn-sm" onClick={open} title={t("inv.count")} aria-label={`${t("inv.count")} ${label}`}>
          <ClipboardList size={14} />
        </button>
      )}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="storeId" value={storeId} />
          <input type="hidden" name="productId" value={productId} />
          <p className="hint sm:col-span-2">{t("inv.countHint", { n: onHand })}</p>
          <Field label={t("inv.counted")} required error={e.counted}>{(p) => <input {...p} name="counted" inputMode="numeric" className="input text-right" autoFocus />}</Field>
          <Field label={t("people.date")} required error={e.date}>{(p) => <input {...p} type="date" name="date" className="input" defaultValue={today()} max={today()} />}</Field>
          <Field label={t("staff.note")} className="sm:col-span-2">{(p) => <input {...p} name="note" className="input" maxLength={300} />}</Field>
        </div>
      )}
    </FormDialog>
  );
}

export function PolicyForm({ storeId, productId, label, minStock, reorderQty }: P & { minStock: number | null; reorderQty: number | null }) {
  const { t } = useT();
  return (
    <FormDialog
      title={`${t("inv.policy")} · ${label}`}
      action={savePolicy}
      trigger={(open) => (
        <button type="button" className="btn btn-sm" onClick={open} title={t("inv.policy")} aria-label={`${t("inv.policy")} ${label}`}>
          <SlidersHorizontal size={14} />
        </button>
      )}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="storeId" value={storeId} />
          <input type="hidden" name="productId" value={productId} />
          <Field label={t("inv.minStock")} required error={e.minStock}>{(p) => <input {...p} name="minStock" inputMode="numeric" className="input text-right" defaultValue={minStock ?? ""} autoFocus />}</Field>
          <Field label={t("inv.reorderQty")} error={e.reorderQty} hint={t("inv.reorderHint")}>{(p) => <input {...p} name="reorderQty" inputMode="numeric" className="input text-right" defaultValue={reorderQty ?? ""} />}</Field>
        </div>
      )}
    </FormDialog>
  );
}
