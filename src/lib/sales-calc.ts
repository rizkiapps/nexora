/**
 * Sales arithmetic. Pure functions, no I/O — the server, the entry form and the
 * tests all use these, so a number is computed the same way everywhere.
 *
 * Money is handled in integer cents to avoid floating-point drift.
 *   Gross    = Quantity × Unit Price
 *   Net      = Gross − Discount            (0 ≤ Discount ≤ Gross)
 *   Invoice  = Σ line Net
 */

export const toCents = (v: number | string) => Math.round(Number(v) * 100);
export const fromCents = (c: number) => c / 100;
/** Fixed 2-decimal string for Decimal columns. */
export const centsToDecimal = (c: number) => (c / 100).toFixed(2);

export type LineInput = { quantity: number; unitPrice: number | string; discount: number | string };
export type LineResult = { quantity: number; unitPriceCents: number; grossCents: number; discountCents: number; netCents: number };

export type LineError = "qty" | "price" | "discount";

export function computeLine(l: LineInput): { ok: true; line: LineResult } | { ok: false; error: LineError } {
  const quantity = Number(l.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) return { ok: false, error: "qty" };
  const price = Number(l.unitPrice);
  if (!Number.isFinite(price) || price < 0) return { ok: false, error: "price" };
  const unitPriceCents = toCents(price);
  const grossCents = quantity * unitPriceCents;
  const disc = Number(l.discount || 0);
  if (!Number.isFinite(disc) || disc < 0) return { ok: false, error: "discount" };
  const discountCents = toCents(disc);
  if (discountCents > grossCents) return { ok: false, error: "discount" };
  return { ok: true, line: { quantity, unitPriceCents, grossCents, discountCents, netCents: grossCents - discountCents } };
}

export type InvoiceTotals = { units: number; grossCents: number; discountCents: number; netCents: number };

export function sumInvoice(lines: LineResult[]): InvoiceTotals {
  return lines.reduce(
    (t, l) => ({
      units: t.units + l.quantity,
      grossCents: t.grossCents + l.grossCents,
      discountCents: t.discountCents + l.discountCents,
      netCents: t.netCents + l.netCents,
    }),
    { units: 0, grossCents: 0, discountCents: 0, netCents: 0 },
  );
}

/**
 * Discount typed by a user, as an amount ("50000", "50.000") or a percentage
 * of the line gross ("10%"). Returns the amount, or NaN if unreadable.
 */
export function resolveDiscount(input: string, grossAmount: number, parseAmount: (s: string) => number): number {
  const s = input.trim();
  if (s === "") return 0;
  const pct = s.match(/^(\d+(?:[.,]\d+)?)\s*%$/);
  if (pct) {
    const p = Number(pct[1].replace(",", "."));
    if (!(p >= 0 && p <= 100)) return NaN;
    return Math.round(grossAmount * p) / 100;
  }
  return parseAmount(s);
}
