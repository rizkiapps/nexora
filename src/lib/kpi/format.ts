import type { Locale } from "@/lib/i18n";

const L = (l: Locale) => (l === "en" ? "en-GB" : "id-ID");

export function fmtNum(l: Locale, v: number | null | undefined, digits = 0) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return new Intl.NumberFormat(L(l), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
}

export function fmtPct(l: Locale, v: number | null | undefined, digits = 1) {
  const s = fmtNum(l, v, digits);
  return s === null ? null : `${s}%`;
}

export function fmtRp(l: Locale, v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return new Intl.NumberFormat(L(l), { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(v);
}

/** Compact rupiah: Rp 1,33 M (miliar) / Rp 850 jt in Indonesian; Rp 1.33B / Rp 850M in English. */
export function fmtRpCompact(l: Locale, v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const abs = Math.abs(v);
  const [div, suf, dig] =
    abs >= 1e12 ? [1e12, l === "en" ? "T" : " T", 2] : abs >= 1e9 ? [1e9, l === "en" ? "B" : " M", 2] : abs >= 1e6 ? [1e6, l === "en" ? "M" : " jt", 1] : abs >= 1e3 ? [1e3, l === "en" ? "K" : " rb", 0] : [1, "", 0];
  return `Rp ${new Intl.NumberFormat(L(l), { maximumFractionDigits: dig as number }).format(v / (div as number))}${suf}`;
}

export function fmtRange(l: Locale, from: string, to: string) {
  const f = new Intl.DateTimeFormat(L(l), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  return from === to ? f.format(a) : f.formatRange(a, b);
}
