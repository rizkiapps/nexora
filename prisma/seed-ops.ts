/**
 * Phase 4 seed.
 *  - seedOpsConfig: default assessment criteria and checklist templates. These are
 *    configuration (editable in the app), not demo data, and only created if missing.
 *  - seedDemoOps: DEMO people/attendance/discipline/operations/inventory records for
 *    the DEMO stores, deterministic, flagged is_demo, only when none exist yet.
 */
import type { PrismaClient } from "../src/generated/prisma/client";
import { todayInTz } from "../src/lib/dates";
import { averageScore } from "../src/lib/ops-rules";

const CRITERIA: Record<string, string[]> = {
  PRODUCT_KNOWLEDGE: ["Fitur & material produk", "Perbandingan antar koleksi", "Garansi & perawatan"],
  CUSTOMER_SERVICE: ["Menyapa & menyambut pelanggan", "Menangani keluhan", "Layanan purna jual"],
  COMMUNICATION: ["Komunikasi verbal", "Bahasa Inggris dasar", "Kerja sama tim"],
  SELLING_SKILLS: ["Menggali kebutuhan pelanggan", "Upselling & cross-selling", "Closing penjualan"],
};

const TEMPLATES: { name: string; type: string; items: [string, boolean][] }[] = [
  { name: "Checklist Pembukaan Toko", type: "OPENING", items: [["Lampu & AC menyala", true], ["Kasir siap, uang modal dihitung", true], ["Display rapi & label harga lengkap", true], ["Lantai & kaca bersih", true], ["Briefing pagi tim", false]] },
  { name: "Checklist Penutupan Toko", type: "CLOSING", items: [["Laporan kasir & setoran", true], ["Produk display dikembalikan ke posisi", true], ["Stockroom terkunci", true], ["Lampu & AC dimatikan", true], ["Alarm diaktifkan", true]] },
  { name: "Kebersihan Harian", type: "CLEANING", items: [["Sapu & pel lantai", true], ["Lap kaca etalase", true], ["Bersihkan area kasir", true], ["Buang sampah", true], ["Bersihkan fitting room", false]] },
  { name: "Audit Toko Bulanan", type: "AUDIT", items: [["Visual merchandising sesuai guideline", true], ["Stockroom tersusun per kategori", true], ["SOP kasir dijalankan", true], ["Perlengkapan K3 tersedia", true], ["Signage promosi terpasang benar", true], ["Kebersihan toilet staf", false]] },
];

export async function seedOpsConfig(db: PrismaClient) {
  let c = 0;
  for (const [area, names] of Object.entries(CRITERIA)) {
    for (const [i, name] of names.entries()) {
      await db.assessmentCriterion.upsert({ where: { area_name: { area, name } }, update: {}, create: { area, name, sortOrder: i + 1 } });
      c++;
    }
  }
  for (const tp of TEMPLATES) {
    const exists = await db.checklistTemplate.findUnique({ where: { name: tp.name } });
    if (!exists) {
      await db.checklistTemplate.create({
        data: { name: tp.name, type: tp.type, items: { create: tp.items.map(([text, required], i) => ({ text, required, sortOrder: i + 1 })) } },
      });
    }
  }
  console.log(`✓ ${c} assessment criteria, ${TEMPLATES.length} checklist templates`);
}

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const DAY = 864e5;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(`${s}T00:00:00Z`);

export async function seedDemoOps(db: PrismaClient) {
  if ((await db.assessment.count({ where: { isDemo: true } })) > 0) {
    console.log("• DEMO operations data already present (skipped)");
    return;
  }
  const r = rng(4242);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const today = todayInTz("Asia/Jakarta");
  const stores = await db.store.findMany({ where: { isDemo: true }, include: { assignments: { include: { staff: true } } } });
  const criteria = await db.assessmentCriterion.findMany({ where: { isActive: true } });
  const templates = await db.checklistTemplate.findMany({ include: { items: true } });
  const products = await db.product.findMany({ where: { isDemo: true, status: "ACTIVE" } });
  const staffOn = (storeId: string, d: string) =>
    stores.find((s) => s.id === storeId)!.assignments.filter((a) => iso(a.startDate) <= d && (!a.endDate || iso(a.endDate) >= d)).map((a) => a.staff);

  // ── People development
  const allStaff = [...new Map(stores.flatMap((s) => s.assignments.map((a) => [a.staffId, { staff: a.staff, storeId: a.storeId }]))).values()];
  for (const { staff, storeId } of allStaff) {
    const base = 2.5 + r() * 1.5;
    for (const [date, lift] of [["2026-06-15", 0], ["2026-11-20", 0.4]] as const) {
      const scores = criteria.map((c) => ({ criterionId: c.id, score: Math.max(1, Math.min(5, Math.round(base + lift + (r() - 0.5) * 2))) }));
      await db.assessment.create({
        data: { staffId: staff.id, storeId, date: day(date), type: date.startsWith("2026-11") ? "APPRAISAL" : "COMPETENCY", rating: date.startsWith("2026-11") ? pick(["MEETS", "MEETS", "EXCEEDS", "BELOW"]) : null, average: averageScore(scores.map((s) => s.score))?.toFixed(2), isDemo: true, scores: { create: scores } },
      });
    }
    await db.developmentGoal.create({ data: { staffId: staff.id, area: "SELLING_SKILLS", title: "Naikkan UPT ke 1,7 lewat cross-selling aksesoris", action: "Tawarkan luggage tag / TSA lock di setiap transaksi koper", targetDate: day("2027-01-31"), status: pick(["OPEN", "IN_PROGRESS"]), isDemo: true } });
    await db.trainingRecord.create({ data: { staffId: staff.id, title: "Product Knowledge: Koleksi Travel 2026", provider: "Training internal", date: day("2026-09-10"), hours: "4.00", status: "COMPLETED", result: "Lulus post-test", isDemo: true } });
    if (r() < 0.6) await db.coachingRecord.create({ data: { staffId: staff.id, date: day("2026-12-05"), topic: "Teknik closing", notes: "Observasi 3 transaksi; perlu konfirmasi kebutuhan sebelum menawarkan produk.", followUp: "Role-play closing 15 menit", followUpDate: day("2026-12-19"), isDemo: true } });
  }

  // ── Attendance (last 45 days) and discipline
  const att = [];
  for (let t = Date.parse(`${today}T00:00:00Z`) - 45 * DAY; t < Date.parse(`${today}T00:00:00Z`); t += DAY) {
    const d = iso(new Date(t));
    for (const s of stores) {
      if (s.openingDate && iso(s.openingDate) > d) continue;
      for (const st of staffOn(s.id, d)) {
        const x = r();
        const status = x < 0.14 ? "OFF" : x < 0.17 ? "LEAVE" : x < 0.19 ? "SICK" : x < 0.205 ? "ABSENT" : x < 0.3 ? "LATE" : "PRESENT";
        const late = status === "LATE" ? 6 + Math.floor(r() * 30) : 0;
        const working = status === "PRESENT" || status === "LATE";
        const inMin = 600 + (status === "LATE" ? late : -Math.floor(r() * 10));
        const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        att.push({
          staffId: st.id, storeId: s.id, date: day(d), status: status as never, lateMinutes: late,
          scheduledStart: working ? "10:00" : null, checkIn: working ? hhmm(inMin) : null, checkOut: working ? hhmm(1320 + Math.floor(r() * 10)) : null,
          breakMinutes: working ? 45 + Math.floor(r() * 30) : null, isDemo: true,
        });
      }
    }
  }
  await db.attendanceRecord.createMany({ data: att, skipDuplicates: true });

  const someone = (i: number) => allStaff[i % allStaff.length];
  const cases = [
    { stage: "OBSERVATION", category: "BREAK_OVERRUN", description: "Istirahat melebihi 60 menit dua kali minggu ini." },
    { stage: "REPORTED", category: "SOP_VIOLATION", description: "Dilaporkan tidak memberi struk kepada pelanggan." },
    { stage: "VERIFIED", category: "LATE", description: "Terlambat 4 kali dalam bulan berjalan (terverifikasi dari absensi)." },
    { stage: "FORMAL_ACTION", category: "ABSENCE", description: "Tidak masuk tanpa keterangan 2 hari." },
  ] as const;
  for (const [i, c] of cases.entries()) {
    const p = someone(i * 2 + 1);
    const verified = c.stage === "VERIFIED" || c.stage === "FORMAL_ACTION";
    await db.disciplineRecord.create({
      data: {
        staffId: p.staff.id, storeId: p.storeId, date: day(iso(new Date(Date.parse(`${today}T00:00:00Z`) - (5 + i * 4) * DAY))), category: c.category, description: c.description, stage: c.stage,
        verifiedAt: verified ? new Date() : null, formalAction: c.stage === "FORMAL_ACTION" ? "WRITTEN_WARNING" : null,
        evaluation: verified ? "Dicek dengan rekap absensi dan konfirmasi supervisor." : null, followUpAction: verified ? "Review ulang 30 hari" : null, isDemo: true,
      },
    });
  }

  // ── Store operations: last 14 days of opening/closing checklists
  const opening = templates.find((x) => x.type === "OPENING");
  const closing = templates.find((x) => x.type === "CLOSING");
  for (let k = 14; k >= 0; k--) {
    const d = iso(new Date(Date.parse(`${today}T00:00:00Z`) - k * DAY));
    for (const s of stores) {
      if (s.openingDate && iso(s.openingDate) > d) continue;
      for (const tp of [opening, closing]) {
        if (!tp) continue;
        const people = staffOn(s.id, d);
        const status = k === 0 ? "ASSIGNED" : k === 1 && r() < 0.5 ? "SUBMITTED" : r() < 0.06 ? "CORRECTION_REQUESTED" : r() < 0.04 ? "ASSIGNED" : "APPROVED";
        const done = status !== "ASSIGNED";
        await db.checklistRun.create({
          data: {
            templateId: tp.id, storeId: s.id, date: day(d), assigneeId: people.length ? pick(people).id : null, status: status as never,
            submittedAt: done ? new Date() : null, reviewedAt: status === "APPROVED" || status === "CORRECTION_REQUESTED" ? new Date() : null,
            reviewNote: status === "CORRECTION_REQUESTED" ? "Foto display belum dilampirkan, mohon lengkapi." : null, isDemo: true,
            items: { create: tp.items.map((it) => ({ text: it.text, required: it.required, sortOrder: it.sortOrder, checked: done ? it.required || r() < 0.7 : false })) },
          },
        });
      }
    }
  }
  const alpha = stores.find((s) => s.code === "DEMO01")!;
  const charlie = stores.find((s) => s.code === "DEMO03")!;
  await db.maintenanceRecord.createMany({
    data: [
      { storeId: alpha.id, date: day("2026-12-02"), area: "AC", description: "AC area display kurang dingin", vendor: "PT Sejuk Abadi (DEMO)", cost: "850000.00", status: "DONE", doneAt: day("2026-12-04"), isDemo: true },
      { storeId: charlie.id, date: day("2026-12-12"), area: "Lampu", description: "2 lampu sorot etalase mati", status: "OPEN", isDemo: true },
      { storeId: alpha.id, date: day("2026-12-15"), area: "Kasir", description: "Printer struk macet", vendor: "Vendor POS (DEMO)", status: "IN_PROGRESS", isDemo: true },
    ],
  });
  await db.correctiveAction.createMany({
    data: [
      { storeId: alpha.id, source: "AUDIT", description: "Signage promo Desember belum diganti", owner: "Supervisor", dueDate: day("2026-12-20"), status: "OPEN", isDemo: true },
      { storeId: charlie.id, source: "CHECKLIST", description: "Stockroom belum dipisah per kategori", owner: "Store Manager", dueDate: day("2026-12-10"), status: "IN_PROGRESS", isDemo: true },
    ],
  });

  // ── Inventory: opening count 1 Nov, weekly receipts, sales deducted from demo invoices.
  // Each product is given a target cover so the demo shows OUT / LOW / FAST / OK / SLOW cases.
  const START = "2026-11-01";
  const sold = await db.$queryRawUnsafe<{ store_id: string; product_id: string; units: bigint }[]>(
    `SELECT t.store_id, i.product_id, sum(i.quantity)::bigint AS units FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
     WHERE t.status = 'COMPLETED' AND t.is_demo AND t.date >= $1::date GROUP BY 1, 2`,
    START,
  );
  const lines = await db.$queryRawUnsafe<{ id: string; store_id: string; date: Date; product_id: string; qty: bigint }[]>(
    `SELECT t.id, t.store_id, t.date, i.product_id, sum(i.quantity)::bigint AS qty FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
     WHERE t.status = 'COMPLETED' AND t.is_demo AND t.date >= $1::date GROUP BY 1, 2, 3, 4`,
    START,
  );
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${START}T00:00:00Z`)) / DAY;
  const covers = [-1, 4, 25, 40, 160]; // -1 = sold out
  const moves = [];
  const policies = [];
  for (const s of stores) {
    for (const [pi, p] of products.entries()) {
      const units = Number(sold.find((x) => x.store_id === s.id && x.product_id === p.id)?.units ?? 0);
      const daily = units / Math.max(1, days);
      const cover = covers[(pi + s.code.charCodeAt(5)) % covers.length];
      const finalOnHand = cover < 0 ? 0 : Math.max(1, Math.round(daily * cover));
      const totalIn = finalOnHand + units;
      const opening = Math.max(1, Math.round(totalIn * 0.35));
      moves.push({ storeId: s.id, productId: p.id, date: day(START), type: "OPENING" as const, quantity: opening, reference: "STOCK_COUNT", isDemo: true });
      let rest = totalIn - opening;
      // weekly receipts on Mondays from 3 Nov
      const mondays: string[] = [];
      for (let t = Date.parse("2026-11-03T00:00:00Z"); t < Date.parse(`${today}T00:00:00Z`); t += 7 * DAY) mondays.push(iso(new Date(t)));
      for (const [k, m] of mondays.entries()) {
        const q = k === mondays.length - 1 ? rest : Math.round(rest / (mondays.length - k));
        if (q > 0) moves.push({ storeId: s.id, productId: p.id, date: day(m), type: "IN" as const, quantity: q, reference: `DO-${m.replaceAll("-", "")}`, isDemo: true });
        rest -= q;
      }
      if (daily > 0) policies.push({ storeId: s.id, productId: p.id, minStock: Math.max(2, Math.round(daily * 10)), reorderQty: Math.max(4, Math.round(daily * 21)) });
    }
  }
  for (const l of lines) moves.push({ storeId: l.store_id, productId: l.product_id, date: l.date, type: "SALE" as const, quantity: -Number(l.qty), transactionId: l.id, isDemo: true });
  for (let i = 0; i < moves.length; i += 2000) await db.stockMovement.createMany({ data: moves.slice(i, i + 2000) });
  await db.stockPolicy.createMany({ data: policies, skipDuplicates: true });
  // The demo stock ledger includes sales deductions, so the demo turns the integration on
  // (only if nobody has set it yet). Real installs keep the default: off.
  // "Not set by a user" = no row, or the seeded default row (updated_by is null).
  const row = await db.appSetting.findUnique({ where: { key: "inventory.deductOnSale" } });
  if (!row) await db.appSetting.create({ data: { key: "inventory.deductOnSale", value: true } });
  else if (row.updatedBy === null) await db.appSetting.update({ where: { key: "inventory.deductOnSale" }, data: { value: true } });

  console.log(`✓ DEMO operations: ${allStaff.length * 2} assessments, ${att.length} attendance rows, ${cases.length} discipline cases, checklists for 15 days, ${moves.length} stock movements`);
}
