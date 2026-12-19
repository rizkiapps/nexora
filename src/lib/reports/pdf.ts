import "server-only";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { Locale } from "@/lib/i18n";
import type { Report } from "./types";
import { cellKind, formatCell } from "./format";

/**
 * The built-in PDF fonts only cover Latin-1, so typographic characters are
 * mapped to plain ones (en dash → "-", narrow spaces → space) and anything
 * else outside Latin-1 becomes "?" rather than garbled output.
 */
export function pdfSafe(s: string) {
  return s
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/[\u00a0\u2000-\u200b\u202f]/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/[^\n\x20-\xff]/g, "?");
}

const BRAND: [number, number, number] = [29, 71, 194];
const SEV: Record<string, [number, number, number]> = { critical: [190, 18, 60], warning: [180, 83, 9], good: [4, 120, 87], info: [71, 85, 105] };

export function toPdf(
  r: Report,
  opts: {
    locale: Locale;
    na: string;
    labels: Record<"scope" | "period" | "generated" | "by" | "demo" | "insights" | "notes" | "page", string>;
    insights: { severity: string; severityLabel: string; text: string }[];
  },
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  doc.setProperties({ title: pdfSafe(`NEXORA - ${r.title}`), creator: "NEXORA" });

  // Header block
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, W, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold").setFontSize(13).text("NEXORA", M, 10.5);
  doc.setFont("helvetica", "normal").setFontSize(9).text("Retail Intelligence & Management System", M + 24, 10.5);
  doc.setTextColor(20, 20, 30);
  doc.setFont("helvetica", "bold").setFontSize(15).text(pdfSafe(r.title), M, 26);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(70, 70, 80);
  const meta = [`${opts.labels.scope}: ${r.scope}`, `${opts.labels.period}: ${r.period}`, `${opts.labels.generated}: ${r.generatedAt} · ${opts.labels.by}: ${r.generatedBy}`];
  doc.text(pdfSafe(meta.join("   |   ")), M, 32);
  let y = 37;
  if (r.demo) {
    doc.setTextColor(180, 83, 9).setFont("helvetica", "bold").text(pdfSafe(opts.labels.demo), M, y);
    y += 5;
  }
  doc.setTextColor(20, 20, 30);

  const sectionTitle = (title: string) => {
    if (y > doc.internal.pageSize.getHeight() - 30) {
      doc.addPage();
      y = 16;
    }
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(20, 20, 30).text(pdfSafe(title), M, y + 4);
    y += 6;
  };

  if (opts.insights.length > 0) {
    sectionTitle(opts.labels.insights);
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      theme: "plain",
      styles: { fontSize: 8.5, cellPadding: 1.6, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 24, fontStyle: "bold" } },
      body: opts.insights.map((i) => [pdfSafe(i.severityLabel), pdfSafe(i.text)]),
      didParseCell: (d) => {
        if (d.column.index === 0) d.cell.styles.textColor = SEV[opts.insights[d.row.index]?.severity] ?? SEV.info;
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  for (const s of r.sections) {
    sectionTitle(s.title);
    const body = [...s.rows, ...(s.total ? [{ ...s.total, strong: true }] : [])];
    if (body.length === 0) {
      // An empty section shows its note (e.g. "No data") instead of a bare header row.
      doc.setFont("helvetica", "italic").setFontSize(9).setTextColor(110, 110, 125).text(pdfSafe(s.note ?? "-"), M, y + 3);
      y += 10;
      continue;
    }
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: 14 },
      head: [s.columns.map((c) => pdfSafe(c.label))],
      body: body.map((row) => s.columns.map((c) => pdfSafe(formatCell(opts.locale, cellKind(c, row), row.cells[c.key] ?? null, opts.na)))),
      theme: "striped",
      headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold", fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 1.4, overflow: "linebreak" },
      columnStyles: Object.fromEntries(s.columns.map((c, i) => [i, { halign: c.kind === "text" ? "left" : "right" }])),
      didParseCell: (d) => {
        if (d.section === "head") d.cell.styles.halign = s.columns[d.column.index]?.kind === "text" ? "left" : "right";
        if (d.section === "body" && body[d.row.index]?.strong) d.cell.styles.fontStyle = "bold";
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  if (r.notes.length > 0) {
    sectionTitle(opts.labels.notes);
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      theme: "plain",
      styles: { fontSize: 7.5, textColor: [90, 90, 100], cellPadding: 1 },
      body: r.notes.map((n) => [pdfSafe(`- ${n}`)]),
    });
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    const H = doc.internal.pageSize.getHeight();
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(120, 120, 130);
    doc.text(pdfSafe(`NEXORA · ${r.title} · ${r.period}${r.demo ? " · DEMO" : ""}`), M, H - 6);
    doc.text(pdfSafe(opts.labels.page.replace("{n}", String(i)).replace("{total}", String(pages))), W - M, H - 6, { align: "right" });
  }
  return Buffer.from(doc.output("arraybuffer"));
}
