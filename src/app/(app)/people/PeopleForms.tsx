"use client";

import { Pencil, Plus } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { labelOr } from "@/lib/i18n";
import { createAssessment, createCareerEvent, createCoaching, saveCriterion, saveGoal, saveTraining, setCriterionActive } from "@/app/actions/people";

const today = () => new Date().toISOString().slice(0, 10);
const AddBtn = ({ open, label, primary }: { open: () => void; label: string; primary?: boolean }) => (
  <button type="button" className={`btn ${primary ? "btn-primary" : "btn-sm"}`} onClick={open}>
    <Plus size={primary ? 16 : 13} /> {label}
  </button>
);
const EditBtn = ({ open, label }: { open: () => void; label: string }) => (
  <button type="button" className="btn btn-sm" onClick={open}>
    <Pencil size={13} /> {label}
  </button>
);

export type CriterionOpt = { id: string; area: string; name: string; description: string | null };

export function AssessmentForm({ staffId, criteria }: { staffId: string; criteria: CriterionOpt[] }) {
  const { t } = useT();
  const areas = [...new Set(criteria.map((c) => c.area))];
  return (
    <FormDialog title={t("people.newAssessment")} action={createAssessment.bind(null, staffId)} wide trigger={(open) => <AddBtn open={open} label={t("people.newAssessment")} />}>
      {(e) => (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("people.date")} required error={e.date}>
              {(p) => <input {...p} type="date" name="date" className="input" defaultValue={today()} />}
            </Field>
            <Field label={t("people.type")} required>
              {(p) => (
                <select {...p} name="type" className="input">
                  <option value="COMPETENCY">{t("people.typeCOMPETENCY")}</option>
                  <option value="APPRAISAL">{t("people.typeAPPRAISAL")}</option>
                </select>
              )}
            </Field>
            <Field label={t("people.rating")} hint={t("people.ratingHint")}>
              {(p) => (
                <select {...p} name="rating" className="input">
                  <option value="">—</option>
                  {["EXCEEDS", "MEETS", "BELOW"].map((r) => (
                    <option key={r} value={r}>
                      {t(`people.rating${r}` as never)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          {e._ && <p className="field-error">{e._}</p>}
          {areas.map((area) => (
            <fieldset key={area} className="rounded-xl border border-line p-3">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-muted">{labelOr(t, `area.${area}`, area)}</legend>
              <div className="space-y-2">
                {criteria
                  .filter((c) => c.area === area)
                  .map((c) => (
                    <div key={c.id} className="grid items-center gap-2 sm:grid-cols-[1fr_120px_1fr]">
                      <label htmlFor={`s-${c.id}`} className="text-[13px]" title={c.description ?? undefined}>
                        {c.name}
                      </label>
                      <select id={`s-${c.id}`} name={`score_${c.id}`} className="input" defaultValue="">
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n} · {t(`people.score${n}` as never)}
                          </option>
                        ))}
                      </select>
                      <input name={`comment_${c.id}`} className="input" placeholder={t("people.comment")} maxLength={300} aria-label={`${c.name} ${t("people.comment")}`} />
                    </div>
                  ))}
              </div>
            </fieldset>
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("people.strengths")}>{(p) => <textarea {...p} name="strengths" className="input" rows={2} maxLength={1000} />}</Field>
            <Field label={t("people.gapsNote")}>{(p) => <textarea {...p} name="gaps" className="input" rows={2} maxLength={1000} />}</Field>
          </div>
          <Field label={t("people.notes")}>{(p) => <textarea {...p} name="notes" className="input" rows={2} maxLength={1000} />}</Field>
        </div>
      )}
    </FormDialog>
  );
}

export type GoalValues = { id: string; title: string; area: string; action: string; targetDate: string; status: string; evaluation: string };

export function GoalForm({ staffId, goal, areas }: { staffId: string; goal?: GoalValues; areas: string[] }) {
  const { t } = useT();
  return (
    <FormDialog
      title={goal ? t("people.editGoal") : t("people.newGoal")}
      action={saveGoal.bind(null, staffId, goal?.id ?? null)}
      trigger={(open) => (goal ? <EditBtn open={open} label={t("common.edit")} /> : <AddBtn open={open} label={t("people.newGoal")} />)}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("people.goalTitle")} required error={e.title} className="sm:col-span-2">
            {(p) => <input {...p} name="title" className="input" defaultValue={goal?.title} maxLength={160} autoFocus />}
          </Field>
          <Field label={t("people.area")}>
            {(p) => (
              <select {...p} name="area" className="input" defaultValue={goal?.area ?? ""}>
                <option value="">—</option>
                {areas.map((a) => (
                  <option key={a} value={a}>
                    {labelOr(t, `area.${a}`, a)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.targetDate")}>{(p) => <input {...p} type="date" name="targetDate" className="input" defaultValue={goal?.targetDate} />}</Field>
          <Field label={t("people.action")} className="sm:col-span-2">
            {(p) => <textarea {...p} name="action" className="input" rows={2} defaultValue={goal?.action} maxLength={1000} />}
          </Field>
          <Field label={t("common.status")}>
            {(p) => (
              <select {...p} name="status" className="input" defaultValue={goal?.status ?? "OPEN"}>
                {["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"].map((s) => (
                  <option key={s} value={s}>
                    {t(`goal.${s}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.evaluation")} hint={t("people.evaluationHint")} error={e.evaluation} className="sm:col-span-2">
            {(p) => <textarea {...p} name="evaluation" className="input" rows={2} defaultValue={goal?.evaluation} maxLength={1000} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export type TrainingValues = { id: string; title: string; provider: string; date: string; hours: string; status: string; result: string };

export function TrainingForm({ staffId, training }: { staffId: string; training?: TrainingValues }) {
  const { t } = useT();
  return (
    <FormDialog
      title={training ? t("people.editTraining") : t("people.assignTraining")}
      action={saveTraining.bind(null, staffId, training?.id ?? null)}
      trigger={(open) => (training ? <EditBtn open={open} label={t("common.edit")} /> : <AddBtn open={open} label={t("people.assignTraining")} />)}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("people.trainingTitle")} required error={e.title} className="sm:col-span-2">
            {(p) => <input {...p} name="title" className="input" defaultValue={training?.title} maxLength={160} autoFocus />}
          </Field>
          <Field label={t("people.provider")}>{(p) => <input {...p} name="provider" className="input" defaultValue={training?.provider} maxLength={120} />}</Field>
          <Field label={t("people.date")} required error={e.date}>
            {(p) => <input {...p} type="date" name="date" className="input" defaultValue={training?.date ?? today()} />}
          </Field>
          <Field label={t("people.hours")} error={e.hours}>{(p) => <input {...p} name="hours" inputMode="decimal" className="input" defaultValue={training?.hours} />}</Field>
          <Field label={t("common.status")}>
            {(p) => (
              <select {...p} name="status" className="input" defaultValue={training?.status ?? "ASSIGNED"}>
                {["ASSIGNED", "COMPLETED", "CANCELLED"].map((s) => (
                  <option key={s} value={s}>
                    {t(`training.${s}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.result")} className="sm:col-span-2">
            {(p) => <textarea {...p} name="result" className="input" rows={2} defaultValue={training?.result} maxLength={500} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function CoachingForm({ staffId }: { staffId: string }) {
  const { t } = useT();
  return (
    <FormDialog title={t("people.newCoaching")} action={createCoaching.bind(null, staffId)} trigger={(open) => <AddBtn open={open} label={t("people.newCoaching")} />}>
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("people.date")} required error={e.date}>
            {(p) => <input {...p} type="date" name="date" className="input" defaultValue={today()} />}
          </Field>
          <Field label={t("people.topic")} required error={e.topic}>{(p) => <input {...p} name="topic" className="input" maxLength={160} />}</Field>
          <Field label={t("people.notes")} className="sm:col-span-2">{(p) => <textarea {...p} name="notes" className="input" rows={3} maxLength={2000} />}</Field>
          <Field label={t("people.followUp")}>{(p) => <input {...p} name="followUp" className="input" maxLength={500} />}</Field>
          <Field label={t("people.followUpDate")}>{(p) => <input {...p} type="date" name="followUpDate" className="input" />}</Field>
        </div>
      )}
    </FormDialog>
  );
}

export function CareerForm({ staffId, position }: { staffId: string; position: string }) {
  const { t } = useT();
  return (
    <FormDialog title={t("people.newCareer")} action={createCareerEvent.bind(null, staffId)} trigger={(open) => <AddBtn open={open} label={t("people.newCareer")} />}>
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("people.date")} required error={e.date}>
            {(p) => <input {...p} type="date" name="date" className="input" defaultValue={today()} />}
          </Field>
          <Field label={t("people.type")} required>
            {(p) => (
              <select {...p} name="type" className="input">
                {["PROMOTION", "ROLE_CHANGE", "RECOGNITION", "CERTIFICATION"].map((s) => (
                  <option key={s} value={s}>
                    {t(`career.${s}` as never)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("people.from")}>{(p) => <input {...p} name="fromValue" className="input" defaultValue={position} maxLength={120} />}</Field>
          <Field label={t("people.to")} hint={t("people.toHint")}>{(p) => <input {...p} name="toValue" className="input" maxLength={120} />}</Field>
          <Field label={t("people.notes")} className="sm:col-span-2">{(p) => <textarea {...p} name="notes" className="input" rows={2} maxLength={1000} />}</Field>
        </div>
      )}
    </FormDialog>
  );
}

export function CriterionForm({ criterion }: { criterion?: CriterionOpt & { sortOrder: number } }) {
  const { t } = useT();
  return (
    <FormDialog
      title={criterion ? t("people.editCriterion") : t("people.newCriterion")}
      action={saveCriterion.bind(null, criterion?.id ?? null)}
      trigger={(open) => (criterion ? <EditBtn open={open} label={t("common.edit")} /> : <AddBtn open={open} label={t("people.newCriterion")} primary />)}
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("people.area")} required error={e.area} hint={t("people.areaHint")}>
            {(p) => <input {...p} name="area" className="input uppercase" list="areas" defaultValue={criterion?.area} maxLength={40} />}
          </Field>
          <datalist id="areas">
            {["PRODUCT_KNOWLEDGE", "CUSTOMER_SERVICE", "COMMUNICATION", "SELLING_SKILLS"].map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <Field label={t("category.sortOrder")}>{(p) => <input {...p} type="number" min={0} name="sortOrder" className="input" defaultValue={criterion?.sortOrder ?? 0} />}</Field>
          <Field label={t("common.name")} required error={e.name} className="sm:col-span-2">
            {(p) => <input {...p} name="name" className="input" defaultValue={criterion?.name} maxLength={120} />}
          </Field>
          <Field label={t("common.description")} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={2} defaultValue={criterion?.description ?? ""} maxLength={300} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export function CriterionToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return <ConfirmButton run={() => setCriterionActive(id, !active)} label={active ? t("common.deactivate") : t("common.activate")} className={active ? "btn btn-sm btn-danger" : "btn btn-sm"} />;
}
