"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/action";
import { useErr, useT } from "@/lib/i18n/client";
import { Modal } from "./Modal";
import { ErrorState } from "./States";
import { toast } from "./Toaster";

type Action = (prev: ActionResult | undefined, fd: FormData) => Promise<ActionResult>;
type Render = (errors: Record<string, string | undefined>) => React.ReactNode;

/**
 * A button that opens a modal form bound to a Server Function.
 * `children` receives translated field errors to render next to inputs.
 * Each opening mounts a fresh form, so old errors never reappear.
 */
export function FormDialog({
  trigger,
  title,
  action,
  children,
  wide,
}: {
  trigger: (open: () => void) => React.ReactNode;
  title: string;
  action: Action;
  children: Render;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  return (
    <>
      {trigger(() => {
        setRound((r) => r + 1);
        setOpen(true);
      })}
      <Modal open={open} onClose={() => setOpen(false)} title={title} wide={wide}>
        {open && <DialogForm key={round} action={action} onDone={() => setOpen(false)} render={children} />}
      </Modal>
    </>
  );
}

function DialogForm({ action, onDone, render }: { action: Action; onDone: () => void; render: Render }) {
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(action, undefined);
  const { t } = useT();
  const err = useErr();
  const router = useRouter();
  const handled = useRef<ActionResult | undefined>(undefined);

  useEffect(() => {
    if (state?.ok && state !== handled.current) {
      handled.current = state;
      toast(t("common.saved"));
      router.refresh();
      onDone();
    }
  }, [state, t, router, onDone]);

  const fieldErrors: Record<string, string | undefined> = {};
  if (state && !state.ok && state.fieldErrors) {
    for (const [k, v] of Object.entries(state.fieldErrors)) fieldErrors[k] = err(v);
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state && !state.ok && state.error && <ErrorState title={err(state.error) ?? ""} />}
      {render(fieldErrors)}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" className="btn" onClick={onDone}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? t("common.saving") : t("common.save")}
        </button>
      </div>
    </form>
  );
}

/** Button that runs a Server Function after a confirm() prompt, e.g. activate/deactivate. */
export function ConfirmButton({
  run,
  confirmText,
  label,
  className = "btn btn-sm",
}: {
  run: () => Promise<ActionResult>;
  confirmText?: string;
  label: string;
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const { t } = useT();
  const err = useErr();
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={async () => {
        if (confirmText && !window.confirm(confirmText)) return;
        setPending(true);
        const r = await run();
        setPending(false);
        if (r.ok) {
          toast(t("common.saved"));
          router.refresh();
        } else toast(err(r.error) ?? t("common.error"), "error");
      }}
    >
      {label}
    </button>
  );
}
