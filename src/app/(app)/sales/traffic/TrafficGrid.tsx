"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTraffic } from "@/app/actions/traffic";
import { ErrorState } from "@/components/ui/States";
import { toast } from "@/components/ui/Toaster";
import { useErr, useT } from "@/lib/i18n/client";

type Day = { date: string; label: string; weekday: string; count: number | null; invoices: number };

/** One row per day. Empty input = not entered (stored as no row), "0" = zero visitors. */
export function TrafficGrid({ storeId, days, today, readOnly }: { storeId: string; days: Day[]; today: string; readOnly: boolean }) {
  const { t } = useT();
  const err = useErr();
  const router = useRouter();
  const [pending, start] = useTransition();
  const initial = useMemo(() => Object.fromEntries(days.map((d) => [d.date, d.count === null ? "" : String(d.count)])), [days]);
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [error, setError] = useState<string>();

  const changed = days.filter((d) => values[d.date] !== initial[d.date]);
  const invalid = changed.filter((d) => values[d.date] !== "" && !/^\d+$/.test(values[d.date]));
  const entered = days.filter((d) => values[d.date] !== "").length;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 text-[12.5px] text-muted">
        <span>
          {t("traffic.entered")}: <b className="text-fg">{entered}</b> / {days.filter((d) => d.date <= today).length}
        </span>
        {!readOnly && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || changed.length === 0 || invalid.length > 0}
            onClick={() =>
              start(async () => {
                const r = await saveTraffic({
                  storeId,
                  entries: changed.map((d) => ({ date: d.date, count: values[d.date] === "" ? null : Number(values[d.date]) })),
                });
                if (r.ok) {
                  setError(undefined);
                  toast(t("common.saved"));
                  router.refresh();
                } else setError(err(r.error ?? Object.values(r.fieldErrors ?? {})[0]));
              })
            }
          >
            {pending ? t("common.saving") : `${t("traffic.saveAll")}${changed.length ? ` (${changed.length})` : ""}`}
          </button>
        )}
      </div>
      {error && <div className="p-4"><ErrorState title={error} /></div>}
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{t("traffic.day")}</th>
              <th className="w-48">{t("traffic.count")}</th>
              <th className="num">{t("traffic.invoices")}</th>
              <th className="num">SCR</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const future = d.date > today;
              const v = values[d.date];
              const bad = v !== "" && !/^\d+$/.test(v);
              const n = v === "" || bad ? null : Number(v);
              const scr = n === null ? null : n === 0 ? null : (d.invoices / n) * 100;
              return (
                <tr key={d.date} className={future ? "opacity-40" : ""}>
                  <td>
                    <span className="font-semibold tabular-nums">{d.label}</span> <span className="text-[12px] text-muted">{d.weekday}</span>
                  </td>
                  <td>
                    <input
                      className="input text-right"
                      inputMode="numeric"
                      value={v}
                      disabled={future || readOnly}
                      placeholder={future ? "" : t("traffic.notEntered")}
                      aria-label={`${t("traffic.count")} ${d.label}`}
                      aria-invalid={bad || undefined}
                      onChange={(e) => setValues({ ...values, [d.date]: e.target.value.trim() })}
                    />
                    {bad && <p className="field-error">{t("traffic.invalid")}</p>}
                  </td>
                  <td className="num">{d.invoices || <span className="text-faint">0</span>}</td>
                  <td className="num">{scr === null ? <span className="text-faint">{t("common.na")}</span> : `${scr.toFixed(1)}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
