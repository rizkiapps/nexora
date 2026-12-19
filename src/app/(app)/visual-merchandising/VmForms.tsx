"use client";

import { useState } from "react";
import { Check, Pencil, Plus, RotateCcw } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { useT } from "@/lib/i18n/client";
import { addGuideFile, reviewSubmission, saveGuide, setGuideActive, submitDisplayPhoto } from "@/app/actions/vm";

export function GuideForm({ guide }: { guide?: { id: string; title: string; description: string; dueDate: string } }) {
  const { t } = useT();
  return (
    <FormDialog
      title={guide ? t("vm.editGuide") : t("vm.newGuide")}
      action={saveGuide.bind(null, guide?.id ?? null)}
      wide
      trigger={(open) =>
        guide ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("vm.newGuide")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <Field label={t("vm.title")} required error={e.title}>
            {(p) => <input {...p} name="title" className="input" defaultValue={guide?.title} maxLength={160} autoFocus />}
          </Field>
          <Field label={t("vm.dueDate")} error={e.dueDate}>
            {(p) => <input {...p} name="dueDate" type="date" className="input" defaultValue={guide?.dueDate} />}
          </Field>
          <Field label={t("common.description")} hint={t("vm.descriptionHint")} error={e.description} className="sm:col-span-2">
            {(p) => <textarea {...p} name="description" className="input" rows={5} defaultValue={guide?.description} maxLength={4000} />}
          </Field>
          {!guide && <p className="text-[12px] text-muted sm:col-span-2">{t("vm.filesAfter")}</p>}
        </div>
      )}
    </FormDialog>
  );
}

export function GuideFiles({ guideId }: { guideId: string }) {
  const { t } = useT();
  return <PhotoUploader action={addGuideFile.bind(null, guideId)} accept="image/jpeg,image/png,image/webp,application/pdf" label={t("vm.addFiles")} />;
}

export function ArchiveGuide({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <ConfirmButton
      run={() => setGuideActive(id, !active)}
      label={active ? t("vm.archive") : t("vm.reopen")}
      confirmText={active ? t("vm.archiveConfirm") : undefined}
      className="btn btn-sm"
    />
  );
}

/** Store side: pick the store (if several), add an optional note, send photos. */
export function SubmitDisplay({ guideId, stores }: { guideId: string; stores: { id: string; name: string }[] }) {
  const { t } = useT();
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [note, setNote] = useState("");
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,240px)_1fr]">
        {stores.length > 1 ? (
          <select className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label={t("sales.store")}>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="input flex items-center text-muted">{stores[0]?.name}</div>
        )}
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("vm.notePlaceholder")} maxLength={1000} aria-label={t("vm.note")} />
      </div>
      <PhotoUploader action={submitDisplayPhoto.bind(null, guideId)} extra={{ storeId, note }} label={t("vm.sendPhotos")} />
    </div>
  );
}

export function ReviewForm({ submissionId }: { submissionId: string }) {
  const { t } = useT();
  // Controlled: React resets uncontrolled fields after every form action, so after a
  // "note required" error the choice would silently fall back to "approved".
  const [decision, setDecision] = useState<"APPROVED" | "REVISION">("APPROVED");
  const [note, setNote] = useState("");
  return (
    <FormDialog
      title={t("vm.review")}
      action={reviewSubmission.bind(null, submissionId)}
      trigger={(open) => (
        <button type="button" className="btn btn-sm btn-primary" onClick={open}>
          <Check size={13} /> {t("vm.review")}
        </button>
      )}
    >
      {(e) => (
        <div className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="label">{t("vm.decision")}</legend>
            <input type="hidden" name="decision" value={decision} />
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="radio" name="decisionChoice" value="APPROVED" checked={decision === "APPROVED"} onChange={() => setDecision("APPROVED")} /> <Check size={14} className="text-pos" />{" "}
              {t("vm.st.APPROVED")}
            </label>
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="radio" name="decisionChoice" value="REVISION" checked={decision === "REVISION"} onChange={() => setDecision("REVISION")} /> <RotateCcw size={14} className="text-warn" />{" "}
              {t("vm.st.REVISION")}
            </label>
          </fieldset>
          <Field label={t("vm.reviewNote")} hint={t("vm.reviewNoteHint")} error={e.reviewNote}>
            {(p) => <textarea {...p} name="reviewNote" className="input" rows={3} maxLength={1000} value={note} onChange={(ev) => setNote(ev.target.value)} />}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
