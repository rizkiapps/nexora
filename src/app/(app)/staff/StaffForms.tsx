"use client";

import { ArrowRightLeft, Pencil, Plus } from "lucide-react";
import { FormDialog, ConfirmButton } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createStaff, setStaffActive, transferStaff, updateStaff } from "@/app/actions/staff";

type StoreOpt = { id: string; name: string; code: string };

export type StaffValues = {
  id: string;
  fullName: string;
  employeeCode: string;
  position: string;
  phone: string;
  email: string;
  joinDate: string;
};

function StoreSelect({ stores, name, defaultValue, p }: { stores: StoreOpt[]; name: string; defaultValue?: string; p: object }) {
  return (
    <select {...p} name={name} className="input" defaultValue={defaultValue ?? ""}>
      <option value="">—</option>
      {stores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name} ({s.code})
        </option>
      ))}
    </select>
  );
}

export function StaffForm({ staff, stores }: { staff?: StaffValues; stores: StoreOpt[] }) {
  const { t } = useT();
  return (
    <FormDialog
      title={staff ? t("staff.edit") : t("staff.add")}
      action={staff ? updateStaff.bind(null, staff.id) : createStaff}
      wide
      trigger={(open) =>
        staff ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("staff.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("staff.fullName")} required error={e.fullName} className="sm:col-span-2">
            {(p) => <input {...p} name="fullName" className="input" defaultValue={staff?.fullName} maxLength={120} autoFocus />}
          </Field>
          <Field label={t("staff.code")} hint={staff ? undefined : t("staff.codeHint")} error={e.employeeCode}>
            {(p) => <input {...p} name="employeeCode" className="input uppercase" defaultValue={staff?.employeeCode} maxLength={30} />}
          </Field>
          <Field label={t("staff.position")} error={e.position}>
            {(p) => <input {...p} name="position" className="input" defaultValue={staff?.position} maxLength={80} list="positions" />}
          </Field>
          <datalist id="positions">
            <option value="Sales Associate" />
            <option value="Cashier" />
            <option value="Supervisor" />
            <option value="Assistant Store Manager" />
            <option value="Store Manager" />
          </datalist>
          <Field label={t("staff.phone")} error={e.phone}>
            {(p) => <input {...p} name="phone" className="input" defaultValue={staff?.phone} maxLength={40} inputMode="tel" />}
          </Field>
          <Field label={t("staff.email")} error={e.email}>
            {(p) => <input {...p} name="email" type="email" className="input" defaultValue={staff?.email} maxLength={120} />}
          </Field>
          <Field label={t("staff.joinDate")} error={e.joinDate}>
            {(p) => <input {...p} type="date" name="joinDate" className="input" defaultValue={staff?.joinDate} />}
          </Field>
          {!staff && (
            <>
              <Field label={t("staff.store")} error={e.storeId}>
                {(p) => <StoreSelect stores={stores} name="storeId" p={p} />}
              </Field>
              <Field label={t("staff.effectiveDate")} error={e.startDate} hint={t("staff.startHint")}>
                {(p) => <input {...p} type="date" name="startDate" className="input" />}
              </Field>
            </>
          )}
        </div>
      )}
    </FormDialog>
  );
}

export function TransferForm({ staffId, stores, currentStoreId }: { staffId: string; stores: StoreOpt[]; currentStoreId?: string }) {
  const { t } = useT();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <FormDialog
      title={t("staff.transfer")}
      action={transferStaff.bind(null, staffId)}
      trigger={(open) => (
        <button type="button" className="btn btn-sm" onClick={open}>
          <ArrowRightLeft size={13} /> {t("staff.transfer")}
        </button>
      )}
    >
      {(e) => (
        <div className="space-y-4">
          <Field label={t("staff.transferTo")} required error={e.storeId}>
            {(p) => <StoreSelect stores={stores.filter((s) => s.id !== currentStoreId)} name="storeId" p={p} />}
          </Field>
          <Field label={t("staff.effectiveDate")} required error={e.effectiveDate}>
            {(p) => <input {...p} type="date" name="effectiveDate" className="input" defaultValue={today} />}
          </Field>
          <Field label={t("staff.note")} error={e.note}>
            {(p) => <textarea {...p} name="note" className="input" rows={2} maxLength={300} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function StaffActiveToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <ConfirmButton
      run={() => setStaffActive(id, !active)}
      confirmText={active ? t("staff.deactivateConfirm") : undefined}
      label={active ? t("common.deactivate") : t("common.activate")}
      className={active ? "btn btn-sm btn-danger" : "btn btn-sm"}
    />
  );
}
