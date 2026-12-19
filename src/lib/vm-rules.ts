/** Visual Merchandising: where each store stands on a guideline. Pure. */
export type VmState = "APPROVED" | "SUBMITTED" | "REVISION" | "PENDING" | "OVERDUE";

/** The latest submission decides; with none, the store is pending (overdue after the due date). */
export function storeState(latest: { status: "SUBMITTED" | "APPROVED" | "REVISION" } | null, dueDate: string | null, today: string): VmState {
  if (latest) return latest.status;
  return dueDate && today > dueDate ? "OVERDUE" : "PENDING";
}

export function summarize(states: VmState[]) {
  const c = { APPROVED: 0, SUBMITTED: 0, REVISION: 0, PENDING: 0, OVERDUE: 0 } as Record<VmState, number>;
  for (const s of states) c[s]++;
  return { ...c, total: states.length, donePct: states.length ? (c.APPROVED / states.length) * 100 : null };
}

export const VM_BADGE: Record<VmState, string> = { APPROVED: "badge-pos", SUBMITTED: "badge-gold", REVISION: "badge-warn", PENDING: "badge-muted", OVERDUE: "badge-neg" };
