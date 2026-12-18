"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ConfirmButton, FormDialog } from "@/components/ui/FormDialog";
import { Field } from "@/components/ui/Field";
import { useT } from "@/lib/i18n/client";
import { createUser, setUserActive, updateUser } from "@/app/actions/users";

type Opt = { id: string; name: string };
export type RoleOpt = { id: string; name: string; scope: "ALL" | "REGION" | "ASSIGNED" };
export type UserValues = { id: string; name: string; email: string; roleId: string; staffId: string; storeIds: string[]; regionIds: string[] };

function CheckList({ name, options, selected }: { name: string; options: Opt[]; selected: string[] }) {
  return (
    <div className="max-h-44 overflow-y-auto rounded-[10px] border border-line-strong bg-[var(--input)] p-2">
      {options.length === 0 && <div className="p-1 text-[12.5px] text-faint">—</div>}
      {options.map((o) => (
        <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-panel-2">
          <input type="checkbox" name={name} value={o.id} defaultChecked={selected.includes(o.id)} className="accent-[var(--sapphire)]" />
          {o.name}
        </label>
      ))}
    </div>
  );
}

export function UserForm({
  user,
  roles,
  stores,
  regions,
  staff,
}: {
  user?: UserValues;
  roles: RoleOpt[];
  stores: Opt[];
  regions: Opt[];
  staff: Opt[];
}) {
  const { t } = useT();
  const [roleId, setRoleId] = useState(user?.roleId ?? "");
  const scope = roles.find((r) => r.id === roleId)?.scope;
  return (
    <FormDialog
      title={user ? t("user.edit") : t("user.add")}
      action={user ? updateUser.bind(null, user.id) : createUser}
      wide
      trigger={(open) =>
        user ? (
          <button type="button" className="btn btn-sm" onClick={open}>
            <Pencil size={13} /> {t("common.edit")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={open}>
            <Plus size={16} /> {t("user.add")}
          </button>
        )
      }
    >
      {(e) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.name")} required error={e.name}>
            {(p) => <input {...p} name="name" className="input" defaultValue={user?.name} maxLength={120} autoFocus />}
          </Field>
          <Field label="Email" required error={e.email}>
            {(p) => <input {...p} name="email" type="email" className="input" defaultValue={user?.email} maxLength={160} autoComplete="off" />}
          </Field>
          <Field label={t("user.role")} required error={e.roleId}>
            {(p) => (
              <select {...p} name="roleId" className="input" value={roleId} onChange={(ev) => setRoleId(ev.target.value)}>
                <option value="" disabled>
                  —
                </option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("user.password")} required={!user} hint={user ? t("user.passwordHintEdit") : t("user.passwordHintNew")} error={e.password}>
            {(p) => <input {...p} name="password" type="password" className="input" autoComplete="new-password" maxLength={200} />}
          </Field>
          <Field label={t("user.linkedStaff")} error={e.staffId}>
            {(p) => (
              <select {...p} name="staffId" className="input" defaultValue={user?.staffId ?? ""}>
                <option value="">—</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="sm:col-span-2">
            {scope === "ALL" ? (
              <p className="hint">{t("user.allStores")}</p>
            ) : scope === "REGION" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="label">{t("user.regions")}</div>
                  <CheckList name="regionIds" options={regions} selected={user?.regionIds ?? []} />
                  <p className="hint">{t("user.regionsHint")}</p>
                </div>
                <div>
                  <div className="label">{t("user.stores")}</div>
                  <CheckList name="storeIds" options={stores} selected={user?.storeIds ?? []} />
                </div>
              </div>
            ) : scope === "ASSIGNED" ? (
              <div>
                <div className="label">{t("user.stores")}</div>
                <CheckList name="storeIds" options={stores} selected={user?.storeIds ?? []} />
                <p className="hint">{t("user.storesHint")}</p>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </FormDialog>
  );
}

export function UserActiveToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return (
    <ConfirmButton
      run={() => setUserActive(id, !active)}
      label={active ? t("common.deactivate") : t("common.activate")}
      className={active ? "btn btn-sm btn-danger" : "btn btn-sm"}
    />
  );
}
