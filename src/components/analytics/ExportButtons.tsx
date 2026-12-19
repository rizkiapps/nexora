import { FileSpreadsheet, FileText } from "lucide-react";
import { getT } from "@/lib/i18n/server";

/** Excel + PDF download links for a report kind (uses the audited /api/reports route). */
export async function ExportButtons({ kind, qs, compact }: { kind: string; qs: string; compact?: boolean }) {
  const { t } = await getT();
  const href = (f: "xlsx" | "pdf") => `/api/reports/${kind}?format=${f}${qs ? `&${qs}` : ""}`;
  return (
    <span className="inline-flex gap-1.5">
      <a className={`btn ${compact ? "btn-sm" : ""}`} href={href("xlsx")} download>
        <FileSpreadsheet size={compact ? 14 : 16} aria-hidden /> Excel
      </a>
      <a className={`btn ${compact ? "btn-sm" : ""}`} href={href("pdf")} download>
        <FileText size={compact ? 14 : 16} aria-hidden /> PDF
      </a>
      <span className="sr-only">{t("rep.downloadXlsx")}</span>
    </span>
  );
}
