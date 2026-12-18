import "server-only";
import ExcelJS from "exceljs";
import type { Report, Row, Section } from "./types";
import { cellKind } from "./format";

/**
 * Excel export. Numbers are written as real numbers with a number format, so
 * they can be summed and charted in Excel; missing values are written as "N/A".
 * Percentages are stored as fractions (12.5% → 0.125) with a % format.
 */
const NUM_FMT = { money: '"Rp" #,##0', int: "#,##0", dec1: "#,##0.0", dec2: "#,##0.00", pct: "0.0%", delta: "+0.0%;-0.0%;0.0%" } as const;

export async function toXlsx(r: Report, opts: { na: string; labels: Record<"scope" | "period" | "generated" | "by" | "demo" | "insights" | "notes" | "severity", string>; insights: { severity: string; text: string }[] }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "NEXORA";
  wb.created = new Date();
  wb.title = r.title;

  const used = new Set<string>();
  const sheetName = (s: string) => {
    const base = s.replace(/[[\]:*?/\\]/g, " ").slice(0, 31).trim() || "Sheet";
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 28)} ${i}`;
    used.add(name.toLowerCase());
    return name;
  };

  const header = (ws: ExcelJS.Worksheet, sub: string) => {
    ws.addRow([`NEXORA — ${r.title}`]).font = { bold: true, size: 14 };
    ws.addRow([sub]).font = { bold: true, size: 11 };
    ws.addRow([`${opts.labels.scope}: ${r.scope}`]);
    ws.addRow([`${opts.labels.period}: ${r.period} (${r.periodFrom} – ${r.periodTo})`]);
    ws.addRow([`${opts.labels.generated}: ${r.generatedAt} · ${opts.labels.by}: ${r.generatedBy}`]);
    if (r.demo) ws.addRow([opts.labels.demo]).font = { bold: true, color: { argb: "FFB45309" } };
    ws.addRow([]);
  };

  const writeSection = (s: Section) => {
    const ws = wb.addWorksheet(sheetName(s.title));
    header(ws, s.title);
    const head = ws.addRow(s.columns.map((c) => c.label));
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D47C2" } };
      c.alignment = { vertical: "middle", wrapText: true };
    });
    const headRow = head.number;
    ws.views = [{ state: "frozen", ySplit: headRow }];
    const put = (row: Row) => {
      const xr = ws.addRow(
        s.columns.map((c) => {
          const v = row.cells[c.key];
          const k = cellKind(c, row);
          if (v === null || v === undefined) return k === "text" ? "" : opts.na;
          if (typeof v === "number" && (k === "pct" || k === "delta")) return v / 100;
          return v;
        }),
      );
      s.columns.forEach((c, i) => {
        const k = cellKind(c, row);
        const cell = xr.getCell(i + 1);
        if (k !== "text" && typeof cell.value === "number") cell.numFmt = NUM_FMT[k];
        if (k !== "text") cell.alignment = { horizontal: "right" };
      });
      if (row.strong) xr.font = { bold: true };
      return xr;
    };
    for (const row of s.rows) put(row);
    if (s.rows.length > 0) ws.autoFilter = { from: { row: headRow, column: 1 }, to: { row: headRow + s.rows.length, column: s.columns.length } };
    if (s.total) {
      const tr = put({ ...s.total, strong: true });
      tr.eachCell((c) => (c.border = { top: { style: "thin" } }));
    }
    if (s.note) ws.addRow([s.note]).font = { italic: true, color: { argb: "FF666666" } };
    s.columns.forEach((c, i) => {
      const longest = Math.max(c.label.length, ...s.rows.slice(0, 500).map((r) => String(r.cells[c.key] ?? "").length));
      ws.getColumn(i + 1).width = Math.min(48, Math.max(c.kind === "text" ? 12 : 14, longest + 2));
    });
    return ws;
  };

  if (opts.insights.length > 0) {
    const ws = wb.addWorksheet(sheetName(opts.labels.insights));
    header(ws, opts.labels.insights);
    ws.addRow([opts.labels.severity, opts.labels.insights]).font = { bold: true };
    for (const i of opts.insights) ws.addRow([i.severity, i.text]).getCell(2).alignment = { wrapText: true, vertical: "top" };
    ws.getColumn(1).width = 14;
    ws.getColumn(2).width = 110;
  }
  for (const s of r.sections) writeSection(s);

  const notes = wb.addWorksheet(sheetName(opts.labels.notes));
  header(notes, opts.labels.notes);
  for (const n of r.notes) notes.addRow([n]).getCell(1).alignment = { wrapText: true };
  notes.getColumn(1).width = 120;

  return Buffer.from(await wb.xlsx.writeBuffer());
}
