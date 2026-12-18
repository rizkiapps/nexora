/** Business-date helpers. Business dates are stored as @db.Date (UTC midnight). */

/** Today's date (YYYY-MM-DD) in the given IANA timezone, e.g. Asia/Jakarta. */
export function todayInTz(tz: string, now = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const isoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const dateFromIso = (s: string) => new Date(`${s}T00:00:00Z`);
export const isoFromDate = (d: Date) => d.toISOString().slice(0, 10);

/** First day of the month containing `d` (UTC). */
export const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/** All dates of the month "YYYY-MM" as YYYY-MM-DD strings. */
export function daysOfMonth(ym: string): string[] {
  const [y, m] = ym.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
}

export const isYearMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
