/**
 * DEMO sales history (development only): transactions, items, daily traffic
 * and monthly targets from 2025-01-01 to yesterday for the DEMO stores.
 *
 * Deterministic (seeded PRNG), flagged is_demo = true, invoice numbers start
 * with the DEMO store code. Runs only when no demo transactions exist yet.
 * About 2% of days are left without traffic on purpose, to exercise the
 * "not entered" (≠ zero) handling.
 */
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../src/generated/prisma/client";
import { computeLine, sumInvoice, centsToDecimal } from "../src/lib/sales-calc";
import { todayInTz } from "../src/lib/dates";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROFILE: Record<string, { traffic: number; scr: number; foreign: number; countries: string[]; cities: string[] }> = {
  DEMO01: { traffic: 70, scr: 0.15, foreign: 0.15, countries: ["SG", "MY", "CN", "JP", "AU"], cities: ["Jakarta", "Tangerang", "Bekasi", "Depok", "Bogor"] },
  DEMO02: { traffic: 50, scr: 0.14, foreign: 0.1, countries: ["SG", "MY", "KR"], cities: ["Jakarta", "Bekasi", "Bandung"] },
  DEMO03: { traffic: 85, scr: 0.13, foreign: 0.65, countries: ["AU", "CN", "IN", "GB", "US", "KR", "JP", "SG", "FR", "DE"], cities: ["Denpasar", "Badung", "Gianyar", "Jakarta", "Surabaya"] },
  DEMO04: { traffic: 40, scr: 0.16, foreign: 0.05, countries: ["SG", "MY"], cities: ["Surabaya", "Sidoarjo", "Malang", "Gresik"] },
};

const DAY = 864e5;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function seedDemoSales(db: PrismaClient) {
  if ((await db.transaction.count({ where: { isDemo: true } })) > 0) {
    console.log("• DEMO sales already present (skipped)");
    return;
  }
  const rand = mulberry32(20261218);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];

  const stores = await db.store.findMany({ where: { isDemo: true }, include: { assignments: true } });
  const products = await db.product.findMany({ where: { isDemo: true, status: "ACTIVE" } });
  // Cheaper items sell more often: weight ∝ 1/sqrt(price)
  const weights = products.map((p) => 1 / Math.sqrt(Number(p.unitPrice)));
  const wSum = weights.reduce((a, b) => a + b, 0);
  const pickProduct = () => {
    let r = rand() * wSum;
    for (let i = 0; i < products.length; i++) if ((r -= weights[i]) <= 0) return products[i];
    return products[products.length - 1];
  };

  const yesterday = new Date(Date.parse(`${todayInTz("Asia/Jakarta")}T00:00:00Z`) - DAY);
  const start = new Date("2025-01-01T00:00:00Z");

  const txRows: object[] = [];
  const itemRows: object[] = [];
  const trafficRows: object[] = [];
  const monthlyNet = new Map<string, number>(); // storeId|YYYY-MM → cents

  for (const store of stores) {
    const prof = PROFILE[store.code];
    if (!prof) continue;
    const from = store.openingDate && store.openingDate > start ? store.openingDate : start;
    for (let t = from.getTime(); t <= yesterday.getTime(); t += DAY) {
      const date = new Date(t);
      const dow = date.getUTCDay();
      const month = date.getUTCMonth();
      const yearGrowth = date.getUTCFullYear() === 2026 ? 1.08 : 1;
      const season = (dow === 0 || dow === 6 ? 1.35 : 1) * (month === 11 ? 1.3 : month === 6 ? 1.15 : 1);
      const traffic = Math.max(5, Math.round(prof.traffic * season * yearGrowth * (0.75 + rand() * 0.5)));
      if (rand() > 0.02) trafficRows.push({ id: randomUUID(), storeId: store.id, date, count: traffic, isDemo: true });

      const staff = store.assignments.filter((a) => a.startDate <= date && (a.endDate === null || a.endDate >= date)).map((a) => a.staffId);
      if (staff.length === 0) continue;
      const invoices = Math.round(traffic * prof.scr * (0.8 + rand() * 0.4));
      for (let n = 1; n <= invoices; n++) {
        const lineCount = rand() < 0.65 ? 1 : rand() < 0.75 ? 2 : 3;
        const used = new Set<string>();
        const lines = [];
        for (let l = 0; l < lineCount; l++) {
          let p = pickProduct();
          for (let k = 0; k < 5 && used.has(p.id); k++) p = pickProduct();
          used.add(p.id);
          const qty = rand() < 0.9 ? 1 : 2;
          const price = Number(p.unitPrice);
          const disc = rand() < 0.7 ? 0 : Math.round(qty * price * pick([0.05, 0.1, 0.15, 0.2]));
          const r = computeLine({ quantity: qty, unitPrice: price, discount: disc });
          if (r.ok) lines.push({ p, line: r.line });
        }
        const totals = sumInvoice(lines.map((x) => x.line));
        const foreign = rand() < prof.foreign;
        const txId = randomUUID();
        txRows.push({
          id: txId,
          storeId: store.id,
          invoiceNo: `${store.code}-${iso(date).replaceAll("-", "")}-${String(n).padStart(3, "0")}`,
          date,
          salespersonId: pick(staff),
          customerCountry: rand() < 0.85 ? (foreign ? pick(prof.countries) : "ID") : null,
          customerCity: !foreign && rand() < 0.6 ? pick(prof.cities) : null,
          customerType: rand() < 0.7 ? (foreign ? "INTERNATIONAL_TOURIST" : pick(["LOCAL", "LOCAL", "DOMESTIC_TOURIST", "CORPORATE"])) : null,
          units: totals.units,
          grossTotal: centsToDecimal(totals.grossCents),
          discountTotal: centsToDecimal(totals.discountCents),
          netTotal: centsToDecimal(totals.netCents),
          isDemo: true,
        });
        lines.forEach(({ p, line }, i) =>
          itemRows.push({
            id: randomUUID(),
            transactionId: txId,
            lineNo: i + 1,
            productId: p.id,
            sku: p.sku,
            productName: p.name,
            categoryId: p.categoryId,
            quantity: line.quantity,
            unitPrice: centsToDecimal(line.unitPriceCents),
            gross: centsToDecimal(line.grossCents),
            discount: centsToDecimal(line.discountCents),
            net: centsToDecimal(line.netCents),
          }),
        );
        const key = `${store.id}|${iso(date).slice(0, 7)}`;
        monthlyNet.set(key, (monthlyNet.get(key) ?? 0) + totals.netCents);
      }
    }
  }

  const chunk = async <T,>(rows: T[], fn: (batch: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 2000) await fn(rows.slice(i, i + 2000));
  };
  await chunk(trafficRows, (b) => db.dailyTraffic.createMany({ data: b as never, skipDuplicates: true }));
  await chunk(txRows, (b) => db.transaction.createMany({ data: b as never }));
  await chunk(itemRows, (b) => db.transactionItem.createMany({ data: b as never }));

  // 2026 store targets: same month of 2025 × 1.10, rounded to the nearest million (stores without 2025 history get none).
  const targets = [];
  for (const store of stores) {
    for (let m = 1; m <= 12; m++) {
      const ly = monthlyNet.get(`${store.id}|2025-${String(m).padStart(2, "0")}`);
      if (!ly) continue;
      const value = Math.round((ly / 100) * 1.1 / 1e6) * 1e6;
      targets.push({ storeId: store.id, month: new Date(Date.UTC(2026, m - 1, 1)), metric: "NET_SALES" as const, scope: "STORE" as const, value: value.toFixed(4), isDemo: true });
    }
  }
  await db.salesTarget.createMany({ data: targets, skipDuplicates: true });

  console.log(`✓ DEMO sales: ${txRows.length} invoices, ${itemRows.length} items, ${trafficRows.length} traffic days, ${targets.length} targets`);
}
