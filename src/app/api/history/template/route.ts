import ExcelJS from "exceljs";
import { can, getAccessibleStoreIds, getCurrentUser } from "@/lib/auth/current";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { todayInTz } from "@/lib/dates";

/**
 * Last year's data as an Excel file in the import layout, pre-filled with what is
 * already saved (so it doubles as an export): edit, then import it back.
 */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u) return new Response(null, { status: 401 });
  if (!can(u, "target", "view")) return new Response(null, { status: 403 });
  const today = todayInTz((await getSettings())["business.timezone"]);
  const yParam = Number(new URL(req.url).searchParams.get("year"));
  const year = Number.isInteger(yParam) && yParam >= 2000 && yParam <= Number(today.slice(0, 4)) ? yParam : Number(today.slice(0, 4)) - 1;
  const access = await getAccessibleStoreIds();
  const [stores, categories] = await Promise.all([
    db.store.findMany({ where: access === "ALL" ? { isActive: true } : { id: { in: access }, isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    db.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true } }),
  ]);
  const saved = await db.salesHistory.findMany({
    where: { storeId: { in: stores.map((s) => s.id) }, month: { gte: new Date(`${year}-01-01T00:00:00Z`), lte: new Date(`${year}-12-01T00:00:00Z`) } },
  });
  const key = (s: string, m: string, c: string) => `${s}|${m}|${c}`;
  const byKey = new Map(saved.map((h) => [key(h.storeId, h.month.toISOString().slice(0, 7), h.categoryId), h]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "NEXORA";
  const ws = wb.addWorksheet("Data");
  ws.addRow(["Kode toko", "Bulan (YYYY-MM)", "Kategori", "Net sales (Rp)", "Transaksi", "Unit"]).font = { bold: true };
  for (const s of stores)
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${String(m).padStart(2, "0")}`;
      if (month > today.slice(0, 7)) continue;
      for (const c of categories) {
        const h = byKey.get(key(s.id, month, c.id));
        ws.addRow([s.code, month, c.code, h ? Number(h.netSales) : null, h?.invoices ?? null, h?.units ?? null]);
      }
    }
  ws.getColumn(4).numFmt = "#,##0";
  [12, 16, 16, 18, 12, 10].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.views = [{ state: "frozen", ySplit: 1 }];

  const help = wb.addWorksheet("Petunjuk");
  help.addRow(["Isi kolom Net sales (wajib) per toko, bulan dan kategori. Transaksi dan Unit boleh kosong."]);
  help.addRow(["Baris dengan Net sales kosong dilewati. Impor ulang file ini memperbarui data yang sama, tidak membuat ganda."]);
  help.addRow(["Bulan yang punya data di sini memakai angka ini sebagai pengganti transaksi NEXORA untuk toko tersebut."]);
  help.addRow([]);
  help.addRow(["Kode toko", "Nama toko"]).font = { bold: true };
  for (const s of stores) help.addRow([s.code, s.name]);
  help.addRow([]);
  help.addRow(["Kode kategori", "Nama kategori"]).font = { bold: true };
  for (const c of categories) help.addRow([c.code, c.name]);
  help.getColumn(1).width = 22;
  help.getColumn(2).width = 40;

  const body = Buffer.from(await wb.xlsx.writeBuffer());
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="nexora-data-tahun-lalu-${year}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
