import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { can, getCurrentUser } from "@/lib/auth/current";
import { ABOUT_BODY, ABOUT_COVER } from "@/lib/about-samsonite";
import { pdfSafe } from "@/lib/reports/pdf";

/** About Samsonite as a PDF, built from the same content as the in-app page. */
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return new Response(null, { status: 401 });
  if (!can(u, "knowledge", "export")) return new Response(null, { status: 403 });

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 16;
  const width = W - 2 * M;
  let y = 0;
  const ensure = (h: number) => {
    if (y + h > H - 16) {
      doc.addPage();
      y = 18;
    }
  };
  const text = (s: string, size: number, style: "normal" | "bold" | "italic", color: [number, number, number], gapAfter: number, indent = 0) => {
    doc.setFont("helvetica", style).setFontSize(size).setTextColor(...color);
    const lines = doc.splitTextToSize(pdfSafe(s), width - indent) as string[];
    const lh = size * 0.42;
    for (const line of lines) {
      ensure(lh);
      doc.text(line, M + indent, y);
      y += lh;
    }
    y += gapAfter;
  };

  // Cover
  doc.setFillColor(11, 26, 63);
  doc.rect(0, 0, W, 95, "F");
  doc.setTextColor(240, 215, 154).setFont("helvetica", "bold").setFontSize(13).text(pdfSafe(ABOUT_COVER.slice(0, 2).join(" ")), M, 36);
  doc.setTextColor(255, 255, 255).setFontSize(20);
  doc.text(doc.splitTextToSize(pdfSafe(ABOUT_COVER[2] ?? ""), width) as string[], M, 48);
  doc.setFontSize(13).text(pdfSafe(ABOUT_COVER[3] ?? ""), M, 70);
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(205, 214, 235);
  doc.text(doc.splitTextToSize(pdfSafe(ABOUT_COVER.slice(4).join(" ")), width) as string[], M, 80);
  y = 110;

  for (const b of ABOUT_BODY) {
    if (b.type === "table") {
      const [head, ...rows] = b.rows;
      ensure(20);
      autoTable(doc, {
        startY: y,
        margin: { left: M, right: M },
        head: [head.map(pdfSafe)],
        body: rows.map((r) => r.map(pdfSafe)),
        theme: "striped",
        headStyles: { fillColor: [29, 71, 194], textColor: 255, fontStyle: "bold", fontSize: 9 },
        styles: { fontSize: 8.8, cellPadding: 1.8, overflow: "linebreak" },
        columnStyles: { 0: { fontStyle: "bold" } },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
      continue;
    }
    if (/^DAFTAR ISI$/i.test(b.text)) continue;
    if (b.type === "h1") {
      ensure(16);
      y += 3;
      text(b.text, 14, "bold", [11, 26, 63], 1);
      doc.setDrawColor(196, 154, 69).setLineWidth(0.6).line(M, y, M + 28, y);
      y += 5;
    } else if (b.type === "h2") {
      ensure(12);
      text(b.text, 11.5, "bold", [29, 71, 194], 1.5);
    } else if (b.type === "h3") text(b.text, 10.5, "bold", [30, 30, 40], 1);
    else if (b.type === "li") {
      // Drawn bullet: the built-in PDF font has no "•" glyph.
      ensure(5);
      doc.setFillColor(196, 154, 69).circle(M + 1.6, y - 1.3, 0.7, "F");
      text(b.text.replace(/^\d+\.\s*/, ""), 10, "normal", [40, 40, 50], 1, 5);
    }
    else if (/^REFERENSI FOTO:/i.test(b.text)) text(b.href ? `${b.text} (${b.href})` : b.text, 8.5, "italic", [110, 110, 125], 2.5);
    else text(b.text, 10, "normal", [40, 40, 50], 2.5);
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(130, 130, 140);
    doc.text("NEXORA · About Samsonite", M, H - 8);
    doc.text(`${i} / ${pages}`, W - M, H - 8, { align: "right" });
  }
  return new Response(new Uint8Array(doc.output("arraybuffer")), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="About_Samsonite.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
