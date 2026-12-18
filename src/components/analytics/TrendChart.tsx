"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useT } from "@/lib/i18n/client";
import { fmtRp, fmtRpCompact } from "@/lib/kpi/format";

export type TrendPoint = { label: string; current: number | null; lastYear: number | null; currentDate: string; lastYearDate: string };

/**
 * Net sales over the period vs the same dates last year. One y-axis (both are
 * net sales in rupiah), 2px lines, legend + crosshair tooltip, and a table view.
 */
export function TrendChart({ data, height = 260 }: { data: TrendPoint[]; height?: number }) {
  const { t, locale } = useT();
  const [table, setTable] = useState(false);
  const hasLy = data.some((d) => d.lastYear !== null && d.lastYear > 0);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-[var(--series-1)]" aria-hidden /> {t("kpi.thisPeriod")}
        </span>
        {hasLy && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[var(--series-2)]" aria-hidden /> {t("kpi.lastYear")}
          </span>
        )}
        <button type="button" className="ml-auto text-[12px] font-semibold text-sapphire hover:underline" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? t("kpi.showChart") : t("kpi.showTable")}
        </button>
      </div>
      {table ? (
        <div className="max-h-[320px] overflow-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t("traffic.day")}</th>
                <th className="num">{t("kpi.thisPeriod")}</th>
                <th className="num">{t("kpi.lastYear")}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.currentDate}>
                  <td>{d.label}</td>
                  <td className="num">{fmtRp(locale, d.current) ?? "—"}</td>
                  <td className="num">{fmtRp(locale, d.lastYear) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ height }} role="img" aria-label={t("kpi.trend")}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "var(--muted)", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "var(--border-strong)" }} minTickGap={16} />
              <YAxis tick={{ fill: "var(--muted)", fontSize: 11 }} tickLine={false} axisLine={false} width={72} tickFormatter={(v: number) => fmtRpCompact(locale, v) ?? ""} />
              <Tooltip
                cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
                contentStyle={{ background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--fg)", fontSize: 12 }}
                labelStyle={{ color: "var(--muted)", marginBottom: 4 }}
                formatter={(v, name) => [fmtRp(locale, typeof v === "number" ? v : null) ?? "—", name === "current" ? t("kpi.thisPeriod") : t("kpi.lastYear")]}
              />
              {hasLy && <Line type="monotone" dataKey="lastYear" stroke="var(--series-2)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, stroke: "var(--panel)", strokeWidth: 2 }} isAnimationActive={false} connectNulls />}
              <Line type="monotone" dataKey="current" stroke="var(--series-1)" strokeWidth={2} dot={data.length <= 12 ? { r: 3, strokeWidth: 0, fill: "var(--series-1)" } : false} activeDot={{ r: 4.5, stroke: "var(--panel)", strokeWidth: 2 }} isAnimationActive={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
