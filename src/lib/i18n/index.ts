import { DICTS, type DictKey, type Locale } from "./dict";

export type { DictKey, Locale };
export type T = (key: DictKey, vars?: Record<string, string | number>) => string;

export function translator(locale: Locale): T {
  const d = DICTS[locale] ?? DICTS.id;
  return (key, vars) => {
    let s: string = d[key] ?? DICTS.id[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

const NUM_LOCALE: Record<Locale, string> = { id: "id-ID", en: "en-GB" };

export function fmtMoney(locale: Locale, v: number | string | null | undefined, currency = "IDR") {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  return new Intl.NumberFormat(NUM_LOCALE[locale], { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
}

export function fmtDate(locale: Locale, d: Date | string | null | undefined, withTime = false) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat(NUM_LOCALE[locale], {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: withTime ? "Asia/Jakarta" : "UTC", // @db.Date values are UTC midnight
  }).format(date);
}

/** Label for a configurable code (e.g. a custom competency area): translated if known, otherwise the code itself. */
export function labelOr(t: T, key: string, fallback: string) {
  const v = t(key as DictKey);
  return v === key ? fallback : v;
}
