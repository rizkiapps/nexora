/**
 * Manual sales history (last year's data): validation shared by the entry grid and
 * the Excel import. Pure, so it can be tested without a database.
 */
import { parsePrice } from "./money";

export type HistoryInput = { storeId: string; month: string; categoryId: string; net: number; invoices: number | null; units: number | null };
export type HistoryIssue = { row: number; key: string; value?: string };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** "2025-12", "2025-12-01", Excel date, "12/2025" or "Des 2025"-style dates → "2025-12-01" (or null). */
export function normalizeMonth(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m) return MONTH.test(`${m[1]}-${m[2].padStart(2, "0")}`) ? `${m[1]}-${m[2].padStart(2, "0")}-01` : null;
  m = s.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) return MONTH.test(`${m[2]}-${m[1].padStart(2, "0")}`) ? `${m[2]}-${m[1].padStart(2, "0")}-01` : null;
  return null;
}

/** Money cell: number, or text in Indonesian / plain format. Negative or invalid → NaN. */
export function parseMoneyCell(v: unknown): number {
  if (typeof v === "number") return v >= 0 && Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
  const n = parsePrice(String(v ?? ""));
  return n >= 0 ? n : NaN;
}

/** Optional whole number (blank → null). */
export function parseCount(v: unknown): number | null | "bad" {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").trim());
  return Number.isInteger(n) && n >= 0 ? n : "bad";
}

/**
 * Validate sheet rows: [store code, month, category (code or name), net, invoices?, units?].
 * `today` keeps future months out; one row per store × month × category.
 */
export function parseHistoryRows(
  rows: unknown[][],
  lookups: { storeByCode: Map<string, string>; categoryByKey: Map<string, string>; today: string },
): { valid: HistoryInput[]; issues: HistoryIssue[] } {
  const valid: HistoryInput[] = [];
  const issues: HistoryIssue[] = [];
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const row = i + 2; // header is row 1
    const blank = (c: unknown) => c === null || c === undefined || String(c).trim() === "";
    if (r.every(blank)) return;
    if (blank(r[3])) return; // template rows left empty are skipped
    const storeId = lookups.storeByCode.get(String(r[0] ?? "").trim().toUpperCase());
    const month = normalizeMonth(r[1]);
    const categoryId = lookups.categoryByKey.get(String(r[2] ?? "").trim().toUpperCase());
    const net = parseMoneyCell(r[3]);
    const invoices = parseCount(r[4]);
    const units = parseCount(r[5]);
    if (!storeId) return void issues.push({ row, key: "history.badStore", value: String(r[0] ?? "") });
    if (!month) return void issues.push({ row, key: "history.badMonth", value: String(r[1] ?? "") });
    if (month.slice(0, 7) > lookups.today.slice(0, 7)) return void issues.push({ row, key: "history.futureMonth", value: month.slice(0, 7) });
    if (!categoryId) return void issues.push({ row, key: "history.badCategory", value: String(r[2] ?? "") });
    if (Number.isNaN(net)) return void issues.push({ row, key: "history.badNet", value: String(r[3] ?? "") });
    if (invoices === "bad" || units === "bad") return void issues.push({ row, key: "history.badCount" });
    const k = `${storeId}|${month}|${categoryId}`;
    if (seen.has(k)) return void issues.push({ row, key: "history.duplicate" });
    seen.add(k);
    valid.push({ storeId, month, categoryId, net, invoices, units });
  });
  return { valid, issues };
}
