import { shiftMonths, type Range } from "./periods";

export type LflReason = "noOpeningDate" | "tooNew" | "notOpenLastYear" | "closed" | "noHistory";
export type Eligibility = { ok: true } | { ok: false; reason: LflReason };

/**
 * Comparable-store rule (configurable via lfl.minMonthsOpen, default 12):
 * a store is comparable for a period when
 *   1. its opening date is known (never assumed),
 *   2. it opened at least N months before the period starts,
 *   3. it was open for the whole equivalent period last year,
 *   4. it has not closed before the end of the period.
 * Rule 5 (it actually has sales last year) needs data and is checked by the engine.
 */
export function lflEligibility(
  store: { openingDate: string | null; closingDate: string | null },
  current: Range,
  lastYear: Range,
  minMonthsOpen: number,
): Eligibility {
  if (!store.openingDate) return { ok: false, reason: "noOpeningDate" };
  if (store.openingDate > shiftMonths(current.from, -minMonthsOpen)) return { ok: false, reason: "tooNew" };
  if (store.openingDate > lastYear.from) return { ok: false, reason: "notOpenLastYear" };
  if (store.closingDate && store.closingDate < current.to) return { ok: false, reason: "closed" };
  return { ok: true };
}
