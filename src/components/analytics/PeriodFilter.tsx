"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { CalendarDays } from "lucide-react";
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

  const { locale } = useT();
  const short = (iso: string) =>
    new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "id-ID", { day: "numeric", month: "short", year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

  return (
    <div className={`mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center ${pending ? "opacity-70" : ""}`} aria-busy={pending}>
      {/* Row 1 on phones: store + date side by side. */}
      <div className="flex min-w-0 items-center gap-2 sm:contents">
        {!hideStore && (
          <select className="input min-w-0 flex-1 sm:w-auto sm:flex-none" aria-label={t("sales.store")} value={current.store} onChange={(e) => go({ store: e.target.value || null })}>
            <option value="">{t("kpi.allStores")}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {current.period === "custom" ? (
          <>
            <DateButton label={t("sales.filterFrom")} value={current.from} text={short(current.from)} max={today} onPick={(v) => go({ from: v })} />
            <DateButton label={t("sales.filterTo")} value={current.to} text={short(current.to)} max={today} onPick={(v) => go({ to: v })} />
          </>
        ) : (
          <DateButton label={t("kpi.anchorDate")} value={current.date} text={short(current.date)} max={today} onPick={(v) => go({ date: v !== today ? v : null })} />
        )}
      </div>
      {/* Row 2 on phones: period types, scrollable sideways. */}
      <div role="group" aria-label={t("kpi.period")} className="inline-flex max-w-full gap-0.5 self-start overflow-x-auto rounded-xl border border-line bg-panel p-1 sm:order-first sm:flex-wrap sm:self-auto">
        {types.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={current.period === p}
            onClick={() =>
              go(p === "custom" ? { period: p, from: current.from, to: current.to, date: null } : { period: p, from: null, to: null })
            }
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${
              current.period === p ? "bg-[linear-gradient(180deg,#3a6cf0,#1d47c2)] text-white shadow" : "text-muted hover:bg-panel-2 hover:text-fg"
            }`}
          >
            {t(`period.${p}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Compact date control: a calendar button showing the short date. The real date
 * input sits invisibly on top, so a tap opens the phone's own date picker.
 */
function DateButton({ label, value, text, max, onPick }: { label: string; value: string; text: string; max: string; onPick: (v: string) => void }) {
  return (
    <label className="btn relative shrink-0 cursor-pointer gap-1.5 px-3" title={label}>
      <CalendarDays size={16} aria-hidden />
      <span className="hidden text-[12px] text-muted sm:inline">{label}</span>
      <span className="text-[12.5px] font-semibold tabular-nums">{text}</span>
      <input
        type="date"
        aria-label={label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        max={max}
        value={value}
        onChange={(e) => e.target.value && onPick(e.target.value)}
      />
    </label>
  );
}
