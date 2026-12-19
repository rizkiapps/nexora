/**
 * Next action per salesperson, from their own figures compared with the team in the
 * same period. Pure and rule-based: every action names the figure that triggered it.
 */
export type StaffFigures = { staffId: string; net: number; invoices: number; units: number; target: number | null };
export type StaffAction = { key: string; vars: Record<string, number> };

export function staffActions(rows: StaffFigures[], opts: { paceWarnPct: number; remainingDays: number }): Map<string, StaffAction[]> {
  const out = new Map<string, StaffAction[]>();
  const inv = rows.reduce((a, r) => a + r.invoices, 0);
  const units = rows.reduce((a, r) => a + r.units, 0);
  const net = rows.reduce((a, r) => a + r.net, 0);
  const teamUpt = inv > 0 ? units / inv : null;
  const teamAtv = inv > 0 ? net / inv : null;
  const avgInvoices = rows.length ? inv / rows.length : 0;

  for (const r of rows) {
    const a: StaffAction[] = [];
    const upt = r.invoices > 0 ? r.units / r.invoices : null;
    const atv = r.invoices > 0 ? r.net / r.invoices : null;
    const ach = r.target && r.target > 0 ? (r.net / r.target) * 100 : null;
    if (r.invoices === 0) a.push({ key: "staffa.noSales", vars: {} });
    else {
      if (ach === null) a.push({ key: "staffa.noTarget", vars: {} });
      else if (ach >= 100) a.push({ key: "staffa.achieved", vars: { ach } });
      else if (ach < opts.paceWarnPct)
        a.push({ key: opts.remainingDays > 0 ? "staffa.behind" : "staffa.missed", vars: { ach, perDay: opts.remainingDays > 0 ? (r.target! - r.net) / opts.remainingDays : 0 } });
      if (teamUpt !== null && upt !== null && upt < teamUpt * 0.9) a.push({ key: "staffa.upt", vars: { upt, teamUpt } });
      if (teamAtv !== null && atv !== null && atv < teamAtv * 0.9) a.push({ key: "staffa.atv", vars: { atv, teamAtv } });
      if (rows.length > 1 && r.invoices < avgInvoices * 0.8) a.push({ key: "staffa.invoices", vars: { n: r.invoices, teamInvoices: avgInvoices } });
      if (a.length === 0 || (a.length === 1 && a[0].key === "staffa.noTarget")) a.push({ key: "staffa.keep", vars: {} });
    }
    out.set(r.staffId, a);
  }
  return out;
}
