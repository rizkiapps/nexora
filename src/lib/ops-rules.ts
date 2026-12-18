/**
 * Pure rules for Phase 4 (people, attendance, discipline, inventory).
 * No I/O, so they're unit-tested and shared by server actions and pages.
 */

// ───────── Assessments ─────────

export const SCORE_MIN = 1;
export const SCORE_MAX = 5;
/** A criterion scored below this is a skill gap. */
export const GAP_BELOW = 3;

export function averageScore(scores: number[]): number | null {
  const valid = scores.filter((s) => Number.isInteger(s) && s >= SCORE_MIN && s <= SCORE_MAX);
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
}

export function skillGaps<T extends { score: number }>(scores: T[]): T[] {
  return scores.filter((s) => s.score < GAP_BELOW);
}

// ───────── Attendance ─────────

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isHHMM = (s: string) => HHMM.test(s);
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** Minutes late = check-in after scheduled start, beyond the grace period. */
export function lateMinutes(scheduled: string | null | undefined, checkIn: string | null | undefined, graceMin = 0): number {
  if (!scheduled || !checkIn || !isHHMM(scheduled) || !isHHMM(checkIn)) return 0;
  const diff = minutes(checkIn) - minutes(scheduled);
  return diff > graceMin ? diff : 0;
}

export type AttendanceInput = { status: "PRESENT" | "LATE" | "ABSENT" | "LEAVE" | "SICK" | "OFF"; scheduledStart?: string | null; checkIn?: string | null };

/**
 * Normalise a status: PRESENT with a late check-in becomes LATE (with minutes);
 * LATE without measurable lateness becomes PRESENT. Other statuses carry no lateness.
 */
export function resolveAttendance(a: AttendanceInput, graceMin = 0): { status: AttendanceInput["status"]; lateMinutes: number } {
  if (a.status !== "PRESENT" && a.status !== "LATE") return { status: a.status, lateMinutes: 0 };
  const late = lateMinutes(a.scheduledStart, a.checkIn, graceMin);
  return late > 0 ? { status: "LATE", lateMinutes: late } : { status: "PRESENT", lateMinutes: 0 };
}

export const breakOverrun = (breakMinutes: number | null | undefined, allowed: number) => (breakMinutes == null ? 0 : Math.max(0, breakMinutes - allowed));

// ───────── Discipline ─────────

export type Stage = "OBSERVATION" | "REPORTED" | "VERIFIED" | "FORMAL_ACTION" | "DISMISSED";

/**
 * Allowed transitions. A record only moves forward one step (or is dismissed);
 * formal action requires a verified violation first.
 */
export const NEXT_STAGES: Record<Stage, Stage[]> = {
  OBSERVATION: ["REPORTED", "DISMISSED"],
  REPORTED: ["VERIFIED", "DISMISSED"],
  VERIFIED: ["FORMAL_ACTION", "DISMISSED"],
  FORMAL_ACTION: [],
  DISMISSED: [],
};
export const canMove = (from: Stage, to: Stage) => NEXT_STAGES[from].includes(to);
/** Verifying, dismissing and formal action are approvals; recording/reporting is not. */
export const needsApproval = (to: Stage) => to === "VERIFIED" || to === "FORMAL_ACTION" || to === "DISMISSED";

// ───────── Inventory ─────────

export type MovementType = "OPENING" | "IN" | "TRANSFER_IN" | "OUT" | "TRANSFER_OUT" | "SALE" | "SALE_REVERSAL" | "ADJUSTMENT";

/** Sign a quantity typed as a positive number according to the movement type. */
export function signedQuantity(type: MovementType, qty: number): number {
  if (type === "ADJUSTMENT") return qty; // already signed
  return ["OUT", "TRANSFER_OUT", "SALE"].includes(type) ? -Math.abs(qty) : Math.abs(qty);
}

export type PeriodStock = { opening: number; incoming: number; outgoing: number; adjustments: number; closing: number };

/**
 * Closing = Opening + Incoming − Outgoing + Adjustments.
 *   opening     = net of all movements before the period
 *   incoming    = IN + TRANSFER_IN
 *   outgoing    = OUT + TRANSFER_OUT + SALE − SALE_REVERSAL (as a positive number)
 *   adjustments = ADJUSTMENT + OPENING counts inside the period
 */
export function periodStock(moves: { date: string; type: MovementType; quantity: number }[], from: string, to: string): PeriodStock {
  let opening = 0, incoming = 0, outgoing = 0, adjustments = 0;
  for (const m of moves) {
    if (m.date < from) opening += m.quantity;
    else if (m.date <= to) {
      if (m.type === "IN" || m.type === "TRANSFER_IN") incoming += m.quantity;
      else if (m.type === "OUT" || m.type === "TRANSFER_OUT" || m.type === "SALE" || m.type === "SALE_REVERSAL") outgoing -= m.quantity;
      else adjustments += m.quantity;
    }
  }
  return { opening, incoming, outgoing, adjustments, closing: opening + incoming - outgoing + adjustments };
}

export type StockClass = "NO_DATA" | "OUT" | "LOW" | "SLOW" | "FAST" | "OK";

/**
 * Classify a store × product from actual stock and actual sales over a window.
 * - NO_DATA: no movement was ever recorded (never assume stock exists).
 * - OUT: on hand ≤ 0.   LOW: on hand below the minimum.
 * - SLOW: stock on hand covers more than `slowCoverDays` of the window's sales rate
 *         (or there is stock and no sales at all in the window).
 * - FAST: cover below `fastCoverDays`.
 */
export function classifyStock(
  x: { hasMovements: boolean; onHand: number; minStock: number | null; soldInWindow: number; windowDays: number },
  th = { slowCoverDays: 90, fastCoverDays: 14 },
): { cls: StockClass; coverDays: number | null } {
  if (!x.hasMovements) return { cls: "NO_DATA", coverDays: null };
  const daily = x.windowDays > 0 ? x.soldInWindow / x.windowDays : 0;
  const coverDays = daily > 0 ? Math.round((x.onHand / daily) * 10) / 10 : null;
  if (x.onHand <= 0) return { cls: "OUT", coverDays: 0 };
  if (x.minStock !== null && x.onHand < x.minStock) return { cls: "LOW", coverDays };
  if (coverDays === null || coverDays > th.slowCoverDays) return { cls: "SLOW", coverDays };
  if (coverDays < th.fastCoverDays) return { cls: "FAST", coverDays };
  return { cls: "OK", coverDays };
}

/** Quantity to reorder: up to min + reorder qty (or 2× min when no reorder qty is set). */
export function suggestedReorder(onHand: number, minStock: number, reorderQty: number | null) {
  if (onHand >= minStock) return 0;
  return reorderQty ?? Math.max(1, minStock * 2 - onHand);
}

// ───────── Checklists ─────────

/** Completion % and whether all required items are done. */
export function checklistProgress(items: { required: boolean; checked: boolean }[]) {
  const done = items.filter((i) => i.checked).length;
  const missingRequired = items.filter((i) => i.required && !i.checked).length;
  return { pct: items.length ? Math.round((done / items.length) * 1000) / 10 : 0, done, total: items.length, complete: missingRequired === 0, missingRequired };
}
