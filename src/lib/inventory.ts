import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

const n = (v: unknown) => (v == null ? 0 : Number(v));
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

export type OnHand = { productId: string; onHand: number; movements: number; lastReceipt: string | null };

/** Stock on hand per product for one store, from the movement ledger only. */
export async function stockOnHand(storeId: string, asOf?: string): Promise<Map<string, OnHand>> {
  const rows = await db.$queryRaw<{ product_id: string; on_hand: unknown; movements: unknown; last_in: Date | null }[]>(Prisma.sql`
    SELECT product_id, sum(quantity) AS on_hand, count(*) AS movements,
           max(date) FILTER (WHERE type IN ('IN', 'TRANSFER_IN', 'OPENING')) AS last_in
    FROM inventory_movements
    WHERE store_id = ${storeId} ${asOf ? Prisma.sql`AND date <= ${d(asOf)}` : Prisma.empty}
    GROUP BY 1`);
  return new Map(rows.map((r) => [r.product_id, { productId: r.product_id, onHand: n(r.on_hand), movements: n(r.movements), lastReceipt: r.last_in?.toISOString().slice(0, 10) ?? null }]));
}

/** Units sold per product in a window, from transaction lines (COMPLETED only). */
export async function unitsSold(storeId: string, from: string, to: string): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<{ product_id: string; units: unknown }[]>(Prisma.sql`
    SELECT i.product_id, sum(i.quantity) AS units
    FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
    WHERE t.status = 'COMPLETED' AND t.store_id = ${storeId} AND t.date BETWEEN ${d(from)} AND ${d(to)}
    GROUP BY 1`);
  return new Map(rows.map((r) => [r.product_id, n(r.units)]));
}

/** Opening / incoming / outgoing / adjustments / closing per product for a period (see ops-rules.periodStock). */
export async function periodSummary(storeId: string, from: string, to: string) {
  const rows = await db.$queryRaw<{ product_id: string; opening: unknown; incoming: unknown; outgoing: unknown; adjustments: unknown }[]>(Prisma.sql`
    SELECT product_id,
      sum(quantity) FILTER (WHERE date < ${d(from)}) AS opening,
      sum(quantity) FILTER (WHERE date BETWEEN ${d(from)} AND ${d(to)} AND type IN ('IN', 'TRANSFER_IN')) AS incoming,
      -sum(quantity) FILTER (WHERE date BETWEEN ${d(from)} AND ${d(to)} AND type IN ('OUT', 'TRANSFER_OUT', 'SALE', 'SALE_REVERSAL')) AS outgoing,
      sum(quantity) FILTER (WHERE date BETWEEN ${d(from)} AND ${d(to)} AND type IN ('ADJUSTMENT', 'OPENING')) AS adjustments
    FROM inventory_movements
    WHERE store_id = ${storeId} AND date <= ${d(to)}
    GROUP BY 1`);
  return rows.map((r) => {
    const o = n(r.opening), i = n(r.incoming), out = n(r.outgoing), a = n(r.adjustments);
    return { productId: r.product_id, opening: o, incoming: i, outgoing: out, adjustments: a, closing: o + i - out + a };
  });
}

type Tx = Prisma.TransactionClient;
type Line = { productId: string; quantity: number };

/**
 * Sales → stock integration. Runs only when Settings → inventory.deductOnSale is on,
 * and only for products this store already tracks (has at least one movement):
 * no stock is ever invented for an untracked product.
 *  - mode "sale": post SALE movements for the lines.
 *  - mode "reverse": post SALE_REVERSAL for whatever is still deducted for this transaction.
 */
export async function postSaleMovements(tx: Tx, t: { id: string; storeId: string; date: Date; userId: string }, mode: "sale" | "reverse", lines: Line[] = []) {
  const s = await getSettings();
  if (!s["inventory.deductOnSale"]) return 0;
  if (mode === "reverse") {
    const net = await tx.stockMovement.groupBy({ by: ["productId"], where: { transactionId: t.id }, _sum: { quantity: true } });
    const rows = net.filter((x) => (x._sum.quantity ?? 0) < 0);
    if (rows.length) {
      await tx.stockMovement.createMany({
        data: rows.map((x) => ({ storeId: t.storeId, productId: x.productId, date: t.date, type: "SALE_REVERSAL" as const, quantity: -(x._sum.quantity ?? 0), transactionId: t.id, createdById: t.userId })),
      });
    }
    return rows.length;
  }
  const qty = new Map<string, number>();
  for (const l of lines) qty.set(l.productId, (qty.get(l.productId) ?? 0) + l.quantity);
  const tracked = await tx.stockMovement.findMany({ where: { storeId: t.storeId, productId: { in: [...qty.keys()] } }, distinct: ["productId"], select: { productId: true } });
  const ids = new Set(tracked.map((x) => x.productId));
  const data = [...qty].filter(([p]) => ids.has(p)).map(([productId, q]) => ({ storeId: t.storeId, productId, date: t.date, type: "SALE" as const, quantity: -q, transactionId: t.id, createdById: t.userId }));
  if (data.length) await tx.stockMovement.createMany({ data });
  return data.length;
}
