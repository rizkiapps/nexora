"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { voidSale } from "@/app/actions/sales";
import { Modal } from "@/components/ui/Modal";
import { ErrorState } from "@/components/ui/States";
import { toast } from "@/components/ui/Toaster";
import { useErr, useT } from "@/lib/i18n/client";

export function VoidButton({ id }: { id: string }) {
  const { t } = useT();
  const err = useErr();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className="btn btn-danger" onClick={() => { setOpen(true); setError(undefined); }}>
        <Ban size={15} /> {t("sales.void")}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("sales.void")}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await voidSale(id, reason);
              if (r.ok) {
                setOpen(false);
                toast(t("common.saved"));
                router.refresh();
              } else setError(err(r.error ?? Object.values(r.fieldErrors ?? {})[0]));
            });
          }}
        >
          <p className="rounded-lg bg-warn-soft p-3 text-[13px] text-warn">{t("sales.voidConfirm")}</p>
          {error && <ErrorState title={error} />}
          <div>
            <label htmlFor="reason" className="label">
              {t("sales.voidReason")} <span className="text-neg">*</span>
            </label>
            <textarea id="reason" className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn btn-danger" disabled={pending || reason.trim().length < 5}>
              {t("sales.void")}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
