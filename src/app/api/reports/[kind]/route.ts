import { getCurrentUser } from "@/lib/auth/current";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { exportLabels, prepareReport } from "@/lib/reports/run";
import { toXlsx } from "@/lib/reports/excel";
import { toPdf } from "@/lib/reports/pdf";
import { canUseReport, isReportKind } from "@/lib/reports/types";

/**
 * Download a report as Excel or PDF.
 * Needs reports:export and view on the module the data comes from; the store
 * scope comes from the session, never from the URL. Every export is audited.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/reports/[kind]">) {
  const u = await getCurrentUser();
  if (!u) return new Response(null, { status: 401 });
  const { kind } = await ctx.params;
  if (!isReportKind(kind)) return new Response(null, { status: 404 });
  if (!canUseReport(u.permissions, kind, "export")) return new Response(null, { status: 403 });

  const url = new URL(req.url);
  const format = url.searchParams.get("format");
  if (format !== "xlsx" && format !== "pdf") return new Response(null, { status: 400 });

  const sp = Object.fromEntries(url.searchParams);
  const { t, locale } = await getT();
  const { f, report, insights } = await prepareReport(kind, sp, u, t, locale);
  const labels = exportLabels(t);
  const na = t("common.na");

  const body = format === "xlsx" ? await toXlsx(report, { na, labels, insights }) : toPdf(report, { locale, na, labels, insights });

  await audit(db, {
    userId: u.id,
    action: "EXPORT",
    entity: "report",
    entityId: kind,
    after: {
      format,
      store: f.storeId ?? "ALL",
      stores: f.storeIds.length,
      period: f.period.type,
      from: report.periodFrom,
      to: report.periodTo,
      rows: report.sections.reduce((a, s) => a + s.rows.length, 0),
      demo: report.demo,
    },
  });

  const name = `nexora-${kind}-${report.periodFrom}_${report.periodTo}.${format}`;
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
