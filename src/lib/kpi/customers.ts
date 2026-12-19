import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Range } from "./periods";
import { maskPhone } from "@/lib/privacy";

/**
 * Customer analytics from what is captured on each sale (Sales Management):
 * country / city / type on the invoice, plus the customer record (name, phone).
 * Completed invoices only. A customer is "identified" when the invoice is linked to
 * a customer record (created from a phone number or a name).
 */
const n = (v: unknown) => (v == null ? 0 : Number(v));
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function captureStats(storeIds: string[], r: Range) {
  if (storeIds.length === 0) return null;
  const [x] = await db.$queryRaw<{ total: unknown; country: unknown; city: unknown; type: unknown; identified: unknown; phone: unknown; name: unknown }[]>(Prisma.sql`
    SELECT count(*) AS total,
           count(t.customer_country) AS country,
           count(t.customer_city) AS city,
           count(t.customer_type) AS type,
           count(t.customer_id) AS identified,
           count(c.phone) AS phone,
           count(c.name) AS name
    FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)}`);
  return { total: n(x.total), country: n(x.country), city: n(x.city), type: n(x.type), identified: n(x.identified), phone: n(x.phone), name: n(x.name) };
}

/** Identified customers in the range: new (first purchase ever in the range) vs returning, and repeat buyers. */
export async function customerStats(storeIds: string[], r: Range) {
  if (storeIds.length === 0) return null;
  const [x] = await db.$queryRaw<{ customers: unknown; new_customers: unknown; repeaters: unknown; net: unknown; invoices: unknown }[]>(Prisma.sql`
    WITH p AS (
      SELECT customer_id, count(*) AS inv, sum(net_total) AS net
      FROM transactions
      WHERE status = 'COMPLETED' AND customer_id IS NOT NULL AND store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)}
      GROUP BY 1
    ), first AS (
      SELECT customer_id, min(date) AS first_date FROM transactions
      WHERE status = 'COMPLETED' AND customer_id IN (SELECT customer_id FROM p)
      GROUP BY 1
    )
    SELECT count(*) AS customers,
           count(*) FILTER (WHERE f.first_date >= ${d(r.from)}) AS new_customers,
           count(*) FILTER (WHERE p.inv >= 2) AS repeaters,
           sum(p.net) AS net, sum(p.inv) AS invoices
    FROM p JOIN first f USING (customer_id)`);
  return { customers: n(x.customers), newCustomers: n(x.new_customers), repeaters: n(x.repeaters), net: n(x.net), invoices: n(x.invoices) };
}

export type TopCustomer = { id: string; name: string | null; phone: string | null; invoices: number; net: number; last: string; country: string | null };

/** Top customers by net sales in the range. Phone numbers are masked for display. */
export async function topCustomers(storeIds: string[], r: Range, limit = 10): Promise<TopCustomer[]> {
  if (storeIds.length === 0) return [];
  const rows = await db.$queryRaw<{ id: string; name: string | null; phone: string | null; country: string | null; invoices: unknown; net: unknown; last: Date }[]>(Prisma.sql`
    SELECT c.id, c.name, c.phone, c.country, count(*) AS invoices, sum(t.net_total) AS net, max(t.date) AS last
    FROM transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)}
    GROUP BY 1, 2, 3, 4 ORDER BY sum(t.net_total) DESC LIMIT ${limit}`);
  return rows.map((x) => ({ id: x.id, name: x.name, phone: maskPhone(x.phone), country: x.country, invoices: n(x.invoices), net: n(x.net), last: x.last.toISOString().slice(0, 10) }));
}

export type TypeProfile = { type: string | null; invoices: number; units: number; net: number; topCategory: string | null; topCategoryShare: number | null };

/** Spend profile per customer type: ATV/UPT inputs and the category they buy most. */
export async function typeProfiles(storeIds: string[], r: Range): Promise<TypeProfile[]> {
  if (storeIds.length === 0) return [];
  const [base, cats] = await Promise.all([
    db.$queryRaw<{ type: string | null; invoices: unknown; units: unknown; net: unknown }[]>(Prisma.sql`
      SELECT customer_type AS type, count(*) AS invoices, sum(units) AS units, sum(net_total) AS net
      FROM transactions
      WHERE status = 'COMPLETED' AND store_id IN (${Prisma.join(storeIds)}) AND date BETWEEN ${d(r.from)} AND ${d(r.to)}
      GROUP BY 1`),
    db.$queryRaw<{ type: string | null; category: string; net: unknown }[]>(Prisma.sql`
      SELECT t.customer_type AS type, c.name AS category, sum(i.net) AS net
      FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id JOIN categories c ON c.id = i.category_id
      WHERE t.status = 'COMPLETED' AND t.store_id IN (${Prisma.join(storeIds)}) AND t.date BETWEEN ${d(r.from)} AND ${d(r.to)}
      GROUP BY 1, 2`),
  ]);
  return base.map((b) => {
    const mine = cats.filter((c) => c.type === b.type).sort((x, y) => n(y.net) - n(x.net));
    const total = mine.reduce((a, c) => a + n(c.net), 0);
    return {
      type: b.type,
      invoices: n(b.invoices),
      units: n(b.units),
      net: n(b.net),
      topCategory: mine[0]?.category ?? null,
      topCategoryShare: mine[0] && total > 0 ? (n(mine[0].net) / total) * 100 : null,
    };
  });
}
