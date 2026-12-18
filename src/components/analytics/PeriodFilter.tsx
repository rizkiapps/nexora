"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { useT } from "@/lib/i18n/client";

const TYPES = ["day", "week", "month", "quarter", "semester", "year", "custom"] as const;

/**
 * One filter row for every analytics page: store, period type, anchor date
 * (or from/to for a custom range). State lives in the URL so views are shareable
 * and server-rendered.
 */
export function PeriodFilter({
  stores,
  today,
  current,
  hideStore,
  types = TYPES,
}: {
  stores: { id: string; name: string }[];
  today: string;
  current: { store: string; period: string; date: string; from: string; to: string };
  hideStore?: boolean;
  types?: readonly (typeof TYPES)[number][];
}) {
  const { t } = useT();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    start(() => router.replace(`${path}?${next}`));
  };

  return (
    <div className={`mb-5 flex flex-wrap items-center gap-2 ${pending ? "opacity-70" : ""}`} aria-busy={pending}>
      {!hideStore && (
        <select className="input w-auto" aria-label={t("sales.store")} value={current.store} onChange={(e) => go({ store: e.target.value || null })}>
          <option value="">{t("kpi.allStores")}</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      <div role="group" aria-label={t("kpi.period")} className="inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-panel p-1">
        {types.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={current.period === p}
            onClick={() =>
              go(p === "custom" ? { period: p, from: current.from, to: current.to, date: null } : { period: p, from: null, to: null })
            }
            className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${
              current.period === p ? "bg-[linear-gradient(180deg,#3a6cf0,#1d47c2)] text-white shadow" : "text-muted hover:bg-panel-2 hover:text-fg"
            }`}
          >
            {t(`period.${p}`)}
          </button>
        ))}
      </div>
      {current.period === "custom" ? (
        <>
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            {t("sales.filterFrom")}
            <input type="date" className="input w-auto" max={today} value={current.from} onChange={(e) => e.target.value && go({ from: e.target.value })} />
          </label>
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            {t("sales.filterTo")}
            <input type="date" className="input w-auto" max={today} value={current.to} onChange={(e) => e.target.value && go({ to: e.target.value })} />
          </label>
        </>
      ) : (
        <label className="flex items-center gap-1.5 text-[12px] text-muted">
          {t("kpi.anchorDate")}
          <input type="date" className="input w-auto" max={today} value={current.date} onChange={(e) => go({ date: e.target.value && e.target.value !== today ? e.target.value : null })} />
        </label>
      )}
    </div>
  );
}
