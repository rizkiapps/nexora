"use client";

import { ConfirmButton } from "@/components/ui/FormDialog";
import { useT } from "@/lib/i18n/client";
import { setStoreActive } from "@/app/actions/stores";

export function StoreActiveToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <ConfirmButton
      run={() => setStoreActive(id, !active)}
      confirmText={active ? t("store.deactivateConfirm") : undefined}
      label={active ? t("common.deactivate") : t("common.activate")}
      className={active ? "btn btn-sm btn-danger" : "btn btn-sm"}
    />
  );
}
