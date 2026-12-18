"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { updateBusinessSettings } from "@/app/actions/settings";
import { Field } from "@/components/ui/Field";
import { ErrorState } from "@/components/ui/States";
import { toast } from "@/components/ui/Toaster";
import { useErr, useT } from "@/lib/i18n/client";
import type { ActionResult } from "@/lib/action";

const TIMEZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Singapore", "Asia/Kuala_Lumpur", "UTC"];

export function BusinessForm({ values, readOnly }: { values: Record<string, string | number | boolean>; readOnly: boolean }) {
  const { t, locale } = useT();
  const err = useErr();
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult | undefined, FormData>(updateBusinessSettings, undefined);
  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (state?.ok && state !== handled.current) {
      handled.current = state;
      toast(t("common.saved"));
      router.refresh();
    }
  }, [state, t, router]);
  const months = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", { month: "long" }).format(new Date(2026, i, 1)));
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <form action={action} className="space-y-4">
      {readOnly && <p className="hint">{t("settings.businessReadonly")}</p>}
      {state && !state.ok && state.error && <ErrorState title={err(state.error) ?? ""} />}
      <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
        <Field label={t("settings.timezone")} error={err(fe["business.timezone"])}>
          {(p) => (
            <select {...p} name="business.timezone" className="input" defaultValue={String(values["business.timezone"])}>
              {TIMEZONES.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("settings.weekStart")}>
          {(p) => (
            <select {...p} name="business.weekStart" className="input" defaultValue={String(values["business.weekStart"])}>
              <option value="1">{t("settings.day1")}</option>
              <option value="0">{t("settings.day0")}</option>
              <option value="6">{t("settings.day6")}</option>
            </select>
          )}
        </Field>
        <Field label={t("settings.fiscalStart")}>
          {(p) => (
            <select {...p} name="business.fiscalYearStartMonth" className="input" defaultValue={String(values["business.fiscalYearStartMonth"])}>
              {months.map((m, i) => (
                <option key={i} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("settings.currency")}>
          {(p) => (
            <select {...p} name="business.currency" className="input" defaultValue={String(values["business.currency"])}>
              {["IDR", "USD", "SGD", "MYR"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("settings.lflMinMonths")} hint={t("store.openingHint")} error={err(fe["lfl.minMonthsOpen"])}>
          {(p) => <input {...p} type="number" min={0} max={60} name="lfl.minMonthsOpen" className="input" defaultValue={String(values["lfl.minMonthsOpen"])} />}
        </Field>
        <Field label={t("settings.targetProration")} hint={t("settings.targetProrationHint")}>
          {(p) => (
            <select {...p} name="kpi.targetProration" className="input" defaultValue={String(values["kpi.targetProration"])}>
              <option value="DAILY">{t("settings.prorationDAILY")}</option>
              <option value="NONE">{t("settings.prorationNONE")}</option>
            </select>
          )}
        </Field>
        <Field label={t("settings.eptDef")}>
          {(p) => (
            <select {...p} name="kpi.eptDefinition" className="input" defaultValue={String(values["kpi.eptDefinition"])}>
              <option value="NET_SALES_PER_TRAFFIC">Net sales ÷ traffic</option>
              <option value="GROSS_SALES_PER_TRAFFIC">Gross sales ÷ traffic</option>
            </select>
          )}
        </Field>
        <Field label={t("settings.aurDef")}>
          {(p) => (
            <select {...p} name="kpi.aurDefinition" className="input" defaultValue={String(values["kpi.aurDefinition"])}>
              <option value="NET_SALES_PER_UNIT">Net sales ÷ unit</option>
              <option value="GROSS_SALES_PER_UNIT">Gross sales ÷ unit</option>
            </select>
          )}
        </Field>
        <div className="sm:col-span-2 mt-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted">{t("notif.thresholds")}</div>
        {(
          [
            ["notify.scrMinPct", "notif.th.scr", 100],
            ["notify.declinePct", "notif.th.decline", 100],
            ["notify.paceWarnPct", "notif.th.pace", 200],
            ["notify.trafficMissingDays", "notif.th.traffic", 31],
            ["notify.attendanceIssues", "notif.th.attendance", 31],
          ] as const
        ).map(([name, label, max]) => (
          <Field key={name} label={t(label)} error={err(fe[name])}>
            {(p) => <input {...p} type="number" min={0} max={max} step="any" name={name} className="input" defaultValue={String(values[name])} />}
          </Field>
        ))}
        <div className="sm:col-span-2 mt-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted">{t("settings.attendance")}</div>
        <Field label={t("settings.defaultStart")} error={err(fe["attendance.defaultStart"])}>
          {(p) => <input {...p} name="attendance.defaultStart" className="input font-mono" maxLength={5} defaultValue={String(values["attendance.defaultStart"])} />}
        </Field>
        <Field label={t("settings.grace")}>
          {(p) => <input {...p} type="number" min={0} max={120} name="attendance.graceMinutes" className="input" defaultValue={String(values["attendance.graceMinutes"])} />}
        </Field>
        <Field label={t("settings.breakAllowed")}>
          {(p) => <input {...p} type="number" min={0} max={600} name="attendance.breakAllowedMinutes" className="input" defaultValue={String(values["attendance.breakAllowedMinutes"])} />}
        </Field>
        <div className="sm:col-span-2 mt-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted">{t("nav.m11")}</div>
        <label className="sm:col-span-2 flex items-start gap-2 text-[13px]">
          <input type="checkbox" name="inventory.deductOnSale" className="mt-0.5 h-4 w-4 accent-[var(--sapphire)]" defaultChecked={values["inventory.deductOnSale"] === true} />
          <span>
            <b>{t("settings.deductOnSale")}</b>
            <span className="block text-muted">{t("settings.deductOnSaleHint")}</span>
          </span>
        </label>
        <Field label={t("settings.salesWindow")}>
          {(p) => <input {...p} type="number" min={7} max={365} name="inventory.salesWindowDays" className="input" defaultValue={String(values["inventory.salesWindowDays"])} />}
        </Field>
        <Field label={t("settings.slowCover")}>
          {(p) => <input {...p} type="number" min={1} max={3650} name="inventory.slowCoverDays" className="input" defaultValue={String(values["inventory.slowCoverDays"])} />}
        </Field>
        <Field label={t("settings.fastCover")}>
          {(p) => <input {...p} type="number" min={1} max={365} name="inventory.fastCoverDays" className="input" defaultValue={String(values["inventory.fastCoverDays"])} />}
        </Field>
      </fieldset>
      {!readOnly && (
        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? t("common.saving") : t("common.save")}
          </button>
        </div>
      )}
    </form>
  );
}
