"use client";

import { Pencil, Plus } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { assignChecklist, saveCorrective, saveMaintenance, saveTemplate, setTemplateActive } from "@/app/actions/operations";

type Opt = { id: string; name: string };
const TYPES = ["OPENING", "CLOSING", "CLEANING", "DISPLAY", "STOCKROOM", "CASHIER", "SOP", "AUDIT", "CUSTOM"];
const WORK = ["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"];
const Btn = ({ open, label, edit, primary }: { open: () => void; label: string; edit?: boolean; primary?: boolean }) => (
  <button type="button" className={`btn ${primary ? "btn-primary" : "btn-sm"}`} onClick={open}>
    {edit ? <Pencil size={13} /> : <Plus size={primary ? 16 : 13} />} {label}
  </button>
);

export function TemplateForm({ template }: { template?: { id: string; name: string; type: string; items: string } }) {
  const { t } = useT();
  return (
    <FormDialog
      title={template ? t("ops.editTemplate") : t("ops.newTemplate")}
      action={saveTemplate.bind(null, template?.id ?? null)}
      wide
      trigger={(open) => <Btn open={open} label={template ? t("common.edit") : t("ops.newTemplate")} edit={!!template} primary={!template} />}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.name")} required error={e.name}>{(p) => <input {...p} name="name" className="input" defaultValue={template?.name} maxLength={120} autoFocus />}</Field>
          <Field label={t("people.type")} required>
            {(p) => (
              <select {...p} name="type" className="input" defaultValue={template?.type ?? "OPENING"}>
                {TYPES.map((x) => (
                  <option key={x} value={x}>
                    {t(`ctype.${x}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("ops.items")} required error={e.items} hint={t("ops.itemsHint")} className="sm:col-span-2">
            {(p) => <textarea {...p} name="items" className="input font-mono text-[13px]" rows={10} defaultValue={template?.items} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function TemplateToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return <ConfirmButton run={() => setTemplateActive(id, !active)} label={active ? t("common.deactivate") : t("common.activate")} className={active ? "btn btn-sm btn-danger" : "btn btn-sm"} />;
}

export function AssignForm({ templates, staff, storeId, date }: { templates: Opt[]; staff: Opt[]; storeId: string; date: string }) {
  const { t } = useT();
  return (
    <FormDialog title={t("ops.assign")} action={assignChecklist} trigger={(open) => <Btn open={open} label={t("ops.assign")} primary />}>
      {(e) => (
        <div className="space-y-4">
          <input type="hidden" name="storeId" value={storeId} />
          <Field label={t("ops.template")} required error={e.templateId}>
            {(p) => (
              <select {...p} name="templateId" className="input" defaultValue="">
                <option value="" disabled>
                  —
                </option>
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.date")} required error={e.date}>{(p) => <input {...p} type="date" name="date" className="input" defaultValue={date} />}</Field>
          <Field label={t("ops.assignee")} error={e.assigneeId}>
            {(p) => (
              <select {...p} name="assigneeId" className="input" defaultValue="">
                <option value="">—</option>
                {staff.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export type MaintValues = { id: string; storeId: string; date: string; area: string; description: string; vendor: string; cost: string; status: string; doneAt: string };

export function MaintenanceForm({ stores, rec, defaultStore }: { stores: Opt[]; rec?: MaintValues; defaultStore: string }) {
  const { t } = useT();
  return (
    <FormDialog
      title={rec ? t("ops.editMaint") : t("ops.newMaint")}
      action={saveMaintenance.bind(null, rec?.id ?? null)}
      wide
      trigger={(open) => <Btn open={open} label={rec ? t("common.edit") : t("ops.newMaint")} edit={!!rec} primary={!rec} />}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("sales.store")} required error={e.storeId}>
            {(p) => (
              <select {...p} name="storeId" className="input" defaultValue={rec?.storeId ?? defaultStore}>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.date")} required error={e.date}>{(p) => <input {...p} type="date" name="date" className="input" defaultValue={rec?.date ?? new Date().toISOString().slice(0, 10)} />}</Field>
          <Field label={t("ops.area")} required error={e.area}>{(p) => <input {...p} name="area" className="input" defaultValue={rec?.area} maxLength={80} placeholder="AC, lampu, kasir…" />}</Field>
          <Field label={t("ops.vendor")}>{(p) => <input {...p} name="vendor" className="input" defaultValue={rec?.vendor} maxLength={120} />}</Field>
          <Field label={t("common.description")} required error={e.description} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={2} defaultValue={rec?.description} maxLength={1000} />}
          </Field>
          <Field label={`${t("ops.cost")} (IDR)`} error={e.cost}>{(p) => <input {...p} name="cost" className="input text-right" inputMode="decimal" defaultValue={rec?.cost} />}</Field>
          <Field label={t("common.status")}>
            {(p) => (
              <select {...p} name="status" className="input" defaultValue={rec?.status ?? "OPEN"}>
                {WORK.map((x) => (
                  <option key={x} value={x}>
                    {t(`work.${x}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("ops.doneAt")}>{(p) => <input {...p} type="date" name="doneAt" className="input" defaultValue={rec?.doneAt} />}</Field>
        </div>
      )}
    </FormDialog>
  );
}

export type CorrValues = { id: string; storeId: string; source: string; description: string; owner: string; dueDate: string; status: string; resolution: string };

export function CorrectiveForm({ stores, rec, defaultStore }: { stores: Opt[]; rec?: CorrValues; defaultStore: string }) {
  const { t } = useT();
  return (
    <FormDialog
      title={rec ? t("ops.editCorr") : t("ops.newCorr")}
      action={saveCorrective.bind(null, rec?.id ?? null)}
      wide
      trigger={(open) => <Btn open={open} label={rec ? t("common.edit") : t("ops.newCorr")} edit={!!rec} primary={!rec} />}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("sales.store")} required>
            {(p) => (
              <select {...p} name="storeId" className="input" defaultValue={rec?.storeId ?? defaultStore}>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("ops.source")} required>
            {(p) => (
              <select {...p} name="source" className="input" defaultValue={rec?.source ?? "AUDIT"}>
                {["CHECKLIST", "AUDIT", "MAINTENANCE", "OTHER"].map((x) => (
                  <option key={x} value={x}>
                    {t(`csrc.${x}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("common.description")} required error={e.description} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={2} defaultValue={rec?.description} maxLength={1000} />}
          </Field>
          <Field label={t("ops.owner")}>{(p) => <input {...p} name="owner" className="input" defaultValue={rec?.owner} maxLength={120} />}</Field>
          <Field label={t("ops.due")}>{(p) => <input {...p} type="date" name="dueDate" className="input" defaultValue={rec?.dueDate} />}</Field>
          <Field label={t("common.status")}>
            {(p) => (
              <select {...p} name="status" className="input" defaultValue={rec?.status ?? "OPEN"}>
                {WORK.map((x) => (
                  <option key={x} value={x}>
                    {t(`work.${x}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("ops.resolution")} error={e.resolution} hint={t("ops.resolutionHint")} className="sm:col-span-2">
            {(p) => <textarea {...p} name="resolution" className="input" rows={2} defaultValue={rec?.resolution} maxLength={1000} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
