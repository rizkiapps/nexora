"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAttendance } from "@/app/actions/discipline";
import { ErrorState } from "@/components/ui/States";
import { toast } from "@/components/ui/Toaster";
import { useErr, useT } from "@/lib/i18n/client";
import { resolveAttendance, breakOverrun, isHHMM } from "@/lib/ops-rules";

const STATUSES = ["PRESENT", "LATE", "ABSENT", "LEAVE", "SICK", "OFF"] as const;
type Status = (typeof STATUSES)[number];
export type AttRow = { staffId: string; name: string; status: Status | ""; scheduledStart: string; checkIn: string; checkOut: string; breakMinutes: string; note: string };

/** One line per staff member assigned to the store that day. Empty status = not recorded. */
export function AttendanceGrid({ storeId, date, rows: initialRows, grace, breakAllowed, readOnly }: { storeId: string; date: string; rows: AttRow[]; grace: number; breakAllowed: number; readOnly: boolean }) {
  const { t } = useT();
  const err = useErr();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rows, setRows] = useState(initialRows);
  const [error, setError] = useState<string>();
  const initial = useMemo(() => JSON.stringify(initialRows), [initialRows]);
  const dirty = JSON.stringify(rows) !== initial;
  const set = (i: number, patch: Partial<AttRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const badTime = (v: string) => v !== "" && !isHHMM(v);

  if (rows.length === 0) return <p className="panel p-6 text-center text-[13px] text-muted">{t("sales.noStaff")}</p>;

  return (
    <div className="panel overflow-hidden">
      {error && <div className="p-4"><ErrorState title={error} /></div>}
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{t("staff.fullName")}</th>
              <th>{t("common.status")}</th>
              <th>{t("att.scheduled")}</th>
              <th>{t("att.checkIn")}</th>
              <th>{t("att.checkOut")}</th>
              <th>{t("att.break")}</th>
              <th>{t("att.result")}</th>
              <th>{t("staff.note")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const working = r.status === "PRESENT" || r.status === "LATE";
              const res = r.status ? resolveAttendance({ status: r.status, scheduledStart: r.scheduledStart, checkIn: r.checkIn }, grace) : null;
              const over = breakOverrun(r.breakMinutes === "" ? null : Number(r.breakMinutes), breakAllowed);
              return (
                <tr key={r.staffId}>
                  <td className="font-semibold">{r.name}</td>
                  <td>
                    <select className="input min-w-[9rem]" value={r.status} disabled={readOnly} aria-label={`${t("common.status")} ${r.name}`} onChange={(e) => set(i, { status: e.target.value as Status | "" })}>
                      <option value="">{t("att.notRecorded")}</option>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t(`att.${s}` as never)}
                        </option>
                      ))}
                    </select>
                  </td>
                  {(["scheduledStart", "checkIn", "checkOut"] as const).map((k) => (
                    <td key={k}>
                      <input
                        className="input w-[6.5rem] font-mono"
                        placeholder="HH:MM"
                        inputMode="numeric"
                        maxLength={5}
                        value={r[k]}
                        disabled={readOnly || !working}
                        aria-invalid={badTime(r[k]) || undefined}
                        aria-label={`${t(k === "scheduledStart" ? "att.scheduled" : k === "checkIn" ? "att.checkIn" : "att.checkOut")} ${r.name}`}
                        onChange={(e) => set(i, { [k]: e.target.value })}
                      />
                    </td>
                  ))}
                  <td>
                    <input className="input w-[5.5rem] text-right" inputMode="numeric" placeholder={t("att.minutes")} value={r.breakMinutes} disabled={readOnly || !working} aria-label={`${t("att.break")} ${r.name}`} onChange={(e) => set(i, { breakMinutes: e.target.value.replace(/\D/g, "") })} />
                  </td>
                  <td className="text-[12px]">
                    {res?.status === "LATE" && <span className="badge badge-warn">{t("att.lateBy", { m: res.lateMinutes })}</span>}
                    {res?.status === "PRESENT" && <span className="badge badge-pos">{t("att.onTime")}</span>}
                    {over > 0 && <span className="badge badge-warn ml-1">{t("att.breakOver", { m: over })}</span>}
                  </td>
                  <td>
                    <input className="input min-w-[10rem]" value={r.note} maxLength={300} disabled={readOnly} aria-label={`${t("staff.note")} ${r.name}`} onChange={(e) => set(i, { note: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <div className="flex items-center justify-between gap-2 border-t border-line p-3">
          <span className="text-[12px] text-muted">{t("att.graceNote", { g: grace, b: breakAllowed })}</span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || !dirty || rows.some((r) => badTime(r.scheduledStart) || badTime(r.checkIn) || badTime(r.checkOut))}
            onClick={() =>
              start(async () => {
                const res = await saveAttendance({
                  storeId,
                  date,
                  rows: rows.map((r) => ({
                    staffId: r.staffId,
                    status: r.status || null,
                    scheduledStart: r.scheduledStart,
                    checkIn: r.checkIn,
                    checkOut: r.checkOut,
                    breakMinutes: r.breakMinutes,
                    note: r.note || null,
                  })),
                });
                if (res.ok) {
                  setError(undefined);
                  toast(t("common.saved"));
                  router.refresh();
                } else setError(err(res.error ?? Object.values(res.fieldErrors ?? {})[0]));
              })
            }
          >
            {pending ? t("common.saving") : t("traffic.saveAll")}
          </button>
        </div>
      )}
    </div>
  );
}
