"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess, ForbiddenError, getAccessibleStoreIds } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { getSettings } from "@/lib/settings";
import { todayInTz } from "@/lib/dates";
import { parseHistoryRows, parseMoneyCell, type HistoryIssue } from "@/lib/history-rules";

// Last year's (historical) sales, entered by hand. Uses the target permissions: like
// targets, it is planning data owned by store managers and above.

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

function revalidateAnalytics() {
  for (const p of ["/categories", "/lfl", "/kpi", "/", "/reports", "/notifications"]) revalidatePath(p);
}

/** Save the store × year grid: one net-sales cell per month × category. Blank = remove. */
export async function saveHistoryGrid(storeId: string, year: number, cells: { month: string; categoryId: string; net: string }[]): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("target", "edit");
    await assertStoreAccess(storeId);
    const today = todayInTz((await getSettings())["business.timezone"]);
    if (!Number.isInteger(year) || year < 2000 || year > Number(today.slice(0, 4))) throw new UserError("history.badMonth");
    const ip = await requestIp();
    let saved = 0;
    let removed = 0;
    await db.$transaction(async (tx) => {
      for (const c of cells) {
        if (!/^\d{4}-\d{2}-01$/.test(c.month) || c.month.slice(0, 4) !== String(year) || c.month.slice(0, 7) > today.slice(0, 7)) continue;
        const key = { storeId_month_categoryId: { storeId, month: d(c.month), categoryId: c.categoryId } };
        if (c.net.trim() === "") {
          const r = await tx.salesHistory.deleteMany({ where: { storeId, month: d(c.month), categoryId: c.categoryId } });
          removed += r.count;
          continue;
        }
        const net = parseMoneyCell(c.net);
        if (Number.isNaN(net)) throw new UserError("history.badNet");
        await tx.salesHistory.upsert({
          where: key,
          update: { netSales: net, updatedById: u.id },
          create: { storeId, month: d(c.month), categoryId: c.categoryId, netSales: net, createdById: u.id, updatedById: u.id },
        });
        saved++;
      }
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "sales_history", entityId: `${storeId}:${year}`, after: { saved, removed, via: "grid" }, ip });
    });
    revalidateAnalytics();
    return { ok: true, id: `${saved}:${removed}` };
  });
}

export type ImportResult = { ok: true; saved: number } | { ok: false; error?: string; issues?: HistoryIssue[] };

/** Import an Excel sheet: Kode toko | Bulan | Kategori | Net sales | Transaksi | Unit. All-or-nothing. */
export async function importHistory(fd: FormData): Promise<ImportResult> {
  try {
    const u = await assertPermission("target", "edit");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "common.required" };
    if (file.size > 4 * 1024 * 1024) return { ok: false, error: "attachment.tooBig" };
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer);
    } catch {
      return { ok: false, error: "history.badFile" };
    }
    const ws = wb.worksheets[0];
    if (!ws) return { ok: false, error: "history.badFile" };
    const rows: unknown[][] = [];
    ws.eachRow((r, i) => {
      if (i === 1) return;
      rows.push((r.values as unknown[]).slice(1, 7).map((v) => (v && typeof v === "object" && !(v instanceof Date) ? ((v as { result?: unknown; text?: unknown }).result ?? (v as { text?: unknown }).text ?? null) : v)));
    });
    const access = await getAccessibleStoreIds();
    const [stores, categories, settings] = await Promise.all([
      db.store.findMany({ where: access === "ALL" ? {} : { id: { in: access } }, select: { id: true, code: true } }),
      db.category.findMany({ select: { id: true, code: true, name: true } }),
      getSettings(),
    ]);
    const lookups = {
      storeByCode: new Map(stores.map((s) => [s.code.toUpperCase(), s.id])),
      categoryByKey: new Map(categories.flatMap((c) => [[c.code.toUpperCase(), c.id] as const, [c.name.toUpperCase(), c.id] as const])),
      today: todayInTz(settings["business.timezone"]),
    };
    const { valid, issues } = parseHistoryRows(rows, lookups);
    if (issues.length) return { ok: false, issues: issues.slice(0, 25) };
    if (valid.length === 0) return { ok: false, error: "history.emptyFile" };
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      for (const v of valid) {
        await tx.salesHistory.upsert({
          where: { storeId_month_categoryId: { storeId: v.storeId, month: d(v.month), categoryId: v.categoryId } },
          update: { netSales: v.net, invoices: v.invoices, units: v.units, updatedById: u.id },
          create: { storeId: v.storeId, month: d(v.month), categoryId: v.categoryId, netSales: v.net, invoices: v.invoices, units: v.units, createdById: u.id, updatedById: u.id },
        });
      }
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "sales_history", entityId: "import", after: { rows: valid.length, file: file.name.slice(0, 120), via: "excel" }, ip });
    }, { timeout: 60_000 });
    revalidateAnalytics();
    return { ok: true, saved: valid.length };
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: "common.forbidden" };
    console.error(e);
    return { ok: false, error: "common.error" };
  }
}
