/**
 * Rule-based observations about the customer data captured on sales. Pure: each
 * insight carries the figure behind it; nothing is inferred beyond the data.
 */
export type CustomerInsight = { key: string; severity: "warning" | "info" | "good"; vars: Record<string, number | string> };

export function customerInsights(x: {
  invoices: number;
  withCountry: number;
  withPhone: number;
  customers: number;
  newCustomers: number;
  repeaters: number;
  types: { type: string; invoices: number; net: number }[];
  topForeign: { country: string; growth: number | null } | null;
}): CustomerInsight[] {
  const out: CustomerInsight[] = [];
  if (x.invoices === 0) return out;
  const capture = (x.withCountry / x.invoices) * 100;
  if (capture < 60) out.push({ key: "ci.lowCapture", severity: "warning", vars: { p: capture } });
  else out.push({ key: "ci.goodCapture", severity: "good", vars: { p: capture } });
  const phone = (x.withPhone / x.invoices) * 100;
  if (phone < 30) out.push({ key: "ci.lowPhone", severity: "info", vars: { p: phone } });
  if (x.customers > 0) {
    out.push({ key: "ci.newVsReturning", severity: "info", vars: { n: x.newCustomers, r: x.customers - x.newCustomers, p: (x.newCustomers / x.customers) * 100 } });
    out.push({ key: "ci.repeat", severity: x.repeaters > 0 ? "good" : "info", vars: { n: x.repeaters, p: (x.repeaters / x.customers) * 100 } });
  }
  const typed = x.types.filter((t) => t.invoices >= 5);
  if (typed.length >= 2) {
    const atv = typed.map((t) => ({ ...t, atv: t.net / t.invoices })).sort((a, b) => b.atv - a.atv);
    const hi = atv[0];
    const lo = atv[atv.length - 1];
    if (lo.atv > 0 && hi.atv / lo.atv >= 1.2) out.push({ key: "ci.atvGap", severity: "info", vars: { hi: hi.type, lo: lo.type, hiAtv: hi.atv, loAtv: lo.atv, x: hi.atv / lo.atv } });
  }
  if (x.topForeign) out.push({ key: x.topForeign.growth === null ? "ci.topForeign" : "ci.topForeignGrowth", severity: "info", vars: { country: x.topForeign.country, g: x.topForeign.growth ?? 0 } });
  return out;
}
