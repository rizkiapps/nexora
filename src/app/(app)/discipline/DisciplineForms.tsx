"use client";

import { Paperclip, Plus } from "lucide-react";
import { FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { addDisciplineEvidence, createDisciplineRecord, moveDiscipline } from "@/app/actions/discipline";

const CATEGORIES = ["LATE", "ABSENCE", "BREAK_OVERRUN", "SOP_VIOLATION", "CONDUCT", "OTHER"];
const FORMAL = ["VERBAL_WARNING", "WRITTEN_WARNING", "SP1", "SP2", "SP3", "SUSPENSION"];

export function NewCaseForm({ staff }: { staff: { id: string; name: string }[] }) {
  const { t } = useT();
  return (
    <FormDialog
      title={t("discipline.new")}
      action={createDisciplineRecord}
      wide
      trigger={(open) => (
        <button type="button" className="btn btn-primary" onClick={open}>
          <Plus size={16} /> {t("discipline.new")}
        </button>
      )}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("staff.fullName")} required error={e.staffId}>
            {(p) => (
              <select {...p} name="staffId" className="input" defaultValue="">
                <option value="" disabled>
                  —
                </option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.date")} required error={e.date}>
            {(p) => <input {...p} type="date" name="date" className="input" defaultValue={new Date().toISOString().slice(0, 10)} />}
          </Field>
          <Field label={t("discipline.category")} required>
            {(p) => (
              <select {...p} name="category" className="input">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`dcat.${c}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("discipline.stage")} required hint={t("discipline.stageHint")}>
            {(p) => (
              <select {...p} name="stage" className="input">
                <option value="OBSERVATION">{t("stage.OBSERVATION")}</option>
                <option value="REPORTED">{t("stage.REPORTED")}</option>
              </select>
            )}
          </Field>
          <Field label={t("common.description")} required error={e.description} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={3} maxLength={2000} />}
          </Field>
          <Field label={t("discipline.evidence")} hint={t("attachment.hint")} error={e.evidence} className="sm:col-span-2">
            {(p) => <input {...p} type="file" name="evidence" accept="image/jpeg,image/png,image/webp,application/pdf" className="input !h-auto py-2" />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

/** Buttons for the allowed next stages; each opens a short form. */
export function MoveStage({ id, to }: { id: string; to: "REPORTED" | "VERIFIED" | "FORMAL_ACTION" | "DISMISSED" }) {
  const { t } = useT();
  return (
    <FormDialog
      title={t(`discipline.move.${to}` as never)}
      action={moveDiscipline.bind(null, id)}
      trigger={(open) => (
        <button type="button" className={`btn ${to === "DISMISSED" ? "btn-danger" : to === "FORMAL_ACTION" ? "btn-gold" : "btn-primary"}`} onClick={open}>
          {t(`discipline.move.${to}` as never)}
        </button>
      )}
    >
      {(e) => (
        <div className="space-y-4">
          <input type="hidden" name="to" value={to} />
          {to === "FORMAL_ACTION" && (
            <Field label={t("discipline.formalAction")} required error={e.formalAction}>
              {(p) => (
                <select {...p} name="formalAction" className="input" defaultValue="">
                  <option value="" disabled>
                    —
                  </option>
                  {FORMAL.map((f) => (
                    <option key={f} value={f}>
                      {t(`formal.${f}` as never)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field
            label={to === "DISMISSED" ? t("discipline.dismissReason") : to === "VERIFIED" ? t("discipline.verifyNote") : t("discipline.evaluation")}
            required={to === "DISMISSED" || to === "VERIFIED"}
            error={e.evaluation}
          >
            {(p) => <textarea {...p} name="evaluation" className="input" rows={3} maxLength={1000} />}
          </Field>
          {to !== "DISMISSED" && (
            <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
              <Field label={t("discipline.followUp")}>{(p) => <input {...p} name="followUpAction" className="input" maxLength={1000} />}</Field>
              <Field label={t("discipline.followUpDue")}>{(p) => <input {...p} type="date" name="followUpDue" className="input" />}</Field>
            </div>
          )}
        </div>
      )}
    </FormDialog>
  );
}

export function AddEvidence({ id }: { id: string }) {
  const { t } = useT();
  return (
    <FormDialog
      title={t("discipline.addEvidence")}
      action={addDisciplineEvidence.bind(null, id)}
      trigger={(open) => (
        <button type="button" className="btn btn-sm" onClick={open}>
          <Paperclip size={13} /> {t("discipline.addEvidence")}
        </button>
      )}
    >
      {(e) => (
        <Field label={t("discipline.evidence")} required hint={t("attachment.hint")} error={e.evidence}>
          {(p) => <input {...p} type="file" name="evidence" accept="image/jpeg,image/png,image/webp,application/pdf" className="input !h-auto py-2" />}
        </Field>
      )}
    </FormDialog>
  );
}
