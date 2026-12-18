/**
 * Pure business rules for staff assignments, kept free of I/O so they are unit-tested.
 */

export type OpenAssignment = { storeId: string; startDate: Date } | null;

export type TransferPlan =
  | { ok: true; closeOpenAt: Date | null }
  | { ok: false; error: "staff.sameStore" | "staff.dateBeforeCurrent"; field: "storeId" | "effectiveDate" };

const DAY = 864e5;

/**
 * Decide how a transfer to `toStoreId` effective `effective` (UTC midnight) applies.
 * - Same store as the open assignment → rejected.
 * - Effective date must be after the open assignment's start (a same-day correction
 *   would leave a zero-length assignment and hide the original store).
 * - The open assignment ends the day before the new one starts: no gaps, no overlaps.
 */
export function planTransfer(open: OpenAssignment, toStoreId: string, effective: Date): TransferPlan {
  if (!open) return { ok: true, closeOpenAt: null };
  if (open.storeId === toStoreId) return { ok: false, error: "staff.sameStore", field: "storeId" };
  if (effective.getTime() <= open.startDate.getTime()) {
    return { ok: false, error: "staff.dateBeforeCurrent", field: "effectiveDate" };
  }
  return { ok: true, closeOpenAt: new Date(effective.getTime() - DAY) };
}

/** Which store a staff member was assigned to on a given day (used later for attributing history). */
export function storeOnDate(
  assignments: { storeId: string; startDate: Date; endDate: Date | null }[],
  day: Date,
): string | null {
  const t = day.getTime();
  const hit = assignments.find((a) => a.startDate.getTime() <= t && (a.endDate === null || a.endDate.getTime() >= t));
  return hit?.storeId ?? null;
}
