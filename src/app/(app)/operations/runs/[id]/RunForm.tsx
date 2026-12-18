"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewChecklist, saveChecklist } from "@/app/actions/operations";
import { ErrorState } from "@/components/ui/States";
import { toast } from "@/components/ui/Toaster";
import { useErr, useT } from "@/lib/i18n/client";
import { checklistProgress } from "@/lib/ops-rules";

type Item = { id: string; text: string; required: boolean; checked: boolean; note: string };

export function RunForm({ runId, items: initial, editable, reviewable }: { runId: string; items: Item[]; editable: boolean; reviewable: boolean }) {
  const { t } = useT();
  const err = useErr();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState("");
  const p = checklistProgress(items);

  const save = (submit: boolean) =>
    start(async () => {
      const r = await saveChecklist(runId, { submit, items: items.map((i) => ({ id: i.id, checked: i.checked, note: i.note || null })) });
      if (r.ok) {
        setError(undefined);
        toast(t("common.saved"));
        router.refresh();
      } else setError(err(r.error));
    });
  const review = (d: "APPROVE" | "CORRECTION") =>
    start(async () => {
      const r = await reviewChecklist(runId, d, note);
      if (r.ok) {
        toast(t("common.saved"));
        router.refresh();
      } else setError(err(r.error ?? Object.values(r.fieldErrors ?? {})[0]));
    });

  return (
    <div className="space-y-4">
      {error && <ErrorState title={error} />}
      <div className="panel p-5">
        <div className="mb-3 flex items-center gap-3">
          <div className="h-2 flex-1 rounded-full bg-panel-2" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("ops.progress")}>
            <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${p.pct}%` }} />
          </div>
          <span className="text-[13px] font-semibold tabular-nums">
            {p.done}/{p.total}
          </span>
        </div>
        <ul className="divide-y divide-[var(--border)]">
          {items.map((i, idx) => (
            <li key={i.id} className="flex flex-wrap items-start gap-3 py-2.5">
              <input
                id={`i-${i.id}`}
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--sapphire)]"
                checked={i.checked}
                disabled={!editable}
                onChange={(e) => setItems((xs) => xs.map((x, j) => (j === idx ? { ...x, checked: e.target.checked } : x)))}
              />
              <label htmlFor={`i-${i.id}`} className="min-w-[12rem] flex-1 text-[13.5px]">
                {i.text}
                {i.required ? <span className="ml-1 text-neg" aria-label={t("common.required")}>*</span> : <span className="ml-1 text-[11.5px] text-faint">({t("ops.optional")})</span>}
              </label>
              <input
                className="input w-full sm:w-64"
                placeholder={t("staff.note")}
                value={i.note}
                disabled={!editable}
                maxLength={300}
                aria-label={`${t("staff.note")}: ${i.text}`}
                onChange={(e) => setItems((xs) => xs.map((x, j) => (j === idx ? { ...x, note: e.target.value } : x)))}
              />
            </li>
          ))}
        </ul>
        {editable && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
            {!p.complete && <span className="mr-auto text-[12px] text-warn">{t("ops.requiredLeft", { n: p.missingRequired })}</span>}
            <button type="button" className="btn" disabled={pending} onClick={() => save(false)}>
              {t("ops.saveDraft")}
            </button>
            <button type="button" className="btn btn-primary" disabled={pending || !p.complete} onClick={() => save(true)}>
              {t("ops.submit")}
            </button>
          </div>
        )}
      </div>
      {reviewable && (
        <div className="panel p-5">
          <h2 className="mb-2 text-[14px] font-semibold">{t("ops.review")}</h2>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("ops.reviewNote")} maxLength={1000} aria-label={t("ops.reviewNote")} />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn btn-danger" disabled={pending} onClick={() => review("CORRECTION")}>
              {t("ops.requestCorrection")}
            </button>
            <button type="button" className="btn btn-primary" disabled={pending} onClick={() => review("APPROVE")}>
              {t("ops.approve")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
