import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileText, Info, OctagonAlert } from "lucide-react";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { trend } from "@/lib/kpi/report";
import { allowedKinds, prepareReport } from "@/lib/reports/run";
import { cellKind, formatCell } from "@/lib/reports/format";
import type { InsightSeverity } from "@/lib/reports/insights";
import { canUseReport, isReportKind, type ReportKind } from "@/lib/reports/types";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState, DemoBadge } from "@/components/ui/States";
import { FilterBar } from "@/components/analytics/FilterBar";
import { Card } from "@/components/analytics/Kpi";
import { TrendChart } from "@/components/analytics/TrendChart";

export const metadata: Metadata = { title: "Reports & Business Insights" };

const ICON: Record<InsightSeverity, typeof Info> = { critical: OctagonAlert, warning: AlertTriangle, info: Info, good: CheckCircle2 };
const TONE: Record<InsightSeverity, string> = {
  critical: "text-neg bg-neg-soft",
  warning: "text-warn bg-warn-soft",
  info: "text-sapphire bg-[color-mix(in_srgb,var(--sapphire)_12%,transparent)]",
  good: "text-pos bg-pos-soft",
};
const BADGE: Record<InsightSeverity, string> = { critical: "badge-neg", warning: "badge-warn", good: "badge-pos", info: "badge-muted" };

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const u = await requirePermission("reports", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const kinds = allowedKinds(u);
  const header = <PageHeader num="12" title={t("nav.m12")} subtitle={t("rep.subtitle")} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m12") }]} />;
  if (kinds.length === 0)
    return (
      <>
        {header}
        <div className="panel">
          <EmptyState title={t("rep.noReports")} />
        </div>
      </>
    );

  const kind: ReportKind = isReportKind(sp.type) && kinds.includes(sp.type) ? sp.type : kinds[0];
  const { f, report, insights } = await prepareReport(kind, sp, u, t, locale);
  const series = kind === "executive" || kind === "sales" ? await trend(f, locale) : null;
  const canExport = canUseReport(u.permissions, kind, "export");
  const na = t("common.na");
  const exportHref = (format: "xlsx" | "pdf") => `/api/reports/${kind}?format=${format}&${f.qs}`;

  return (
    <>
      {header}

      <nav aria-label={t("rep.catalog")} className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {kinds.map((k) => {
          const active = k === kind;
          return (
            <Link
              key={k}
              href={`/reports?type=${k}&${f.qs}`}
              aria-current={active ? "page" : undefined}
              className={`rounded-xl border px-3.5 py-2.5 transition ${active ? "border-sapphire bg-[color-mix(in_srgb,var(--sapphire)_10%,transparent)]" : "border-line bg-panel hover:bg-panel-2"}`}
            >
              <div className={`text-[13px] font-semibold ${active ? "text-sapphire" : ""}`}>{t(`rep.k.${k}` as never)}</div>
              <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{t(`rep.d.${k}` as never)}</div>
            </Link>
          );
        })}
      </nav>

      <FilterBar f={f} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold">{report.title}</h2>
          <p className="text-[12.5px] text-muted">
            {report.scope} · {report.period} · {t("rep.generatedAt")} {report.generatedAt}
          </p>
        </div>
        {canExport ? (
          <div className="flex gap-2">
            <a className="btn btn-ghost" href={exportHref("xlsx")} download>
              <FileSpreadsheet size={16} aria-hidden /> {t("rep.downloadXlsx")}
            </a>
            <a className="btn btn-ghost" href={exportHref("pdf")} download>
              <FileText size={16} aria-hidden /> {t("rep.downloadPdf")}
            </a>
          </div>
        ) : (
          <span className="text-[12px] text-faint">{t("rep.noExport")}</span>
        )}
      </div>

      {report.demo && (
        <p className="mb-4 text-[12px] text-muted">
          <DemoBadge /> {t("rep.demoWarning")}
        </p>
      )}

      {insights.length > 0 && (
        <Card title={t("rep.insights")} className="mb-5">
          <ul className="grid gap-2.5 lg:grid-cols-2">
            {insights.map((i, n) => {
              const sev = i.severity as InsightSeverity;
              const Icon = ICON[sev];
              return (
                <li key={n} className="flex gap-3 rounded-xl border border-line p-3">
                  <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${TONE[sev]}`}>
                    <Icon size={16} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <span className={`badge ${BADGE[sev]}`}>{i.severityLabel}</span>
                    <p className="mt-1 text-[13px] leading-relaxed">{i.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11.5px] text-faint">{t("rep.insightNote")}</p>
        </Card>
      )}

      {series && (
        <Card title={t("kpi.trend")} className="mb-5">
          <TrendChart data={series} height={280} />
        </Card>
      )}

      {report.sections.map((s) => (
        <Card key={s.id} title={s.title} className="mb-5">
          {s.rows.length === 0 ? (
            <EmptyState title={t("kpi.noData")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    {s.columns.map((c) => (
                      <th key={c.key} className={c.kind === "text" ? undefined : "num"}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...s.rows, ...(s.total ? [{ ...s.total, strong: true }] : [])].map((row, ri) => (
                    <tr key={ri} className={s.total && ri === s.rows.length ? "border-t-2 border-line" : undefined}>
                      {s.columns.map((c) => {
                        const k = cellKind(c, row);
                        const v = row.cells[c.key] ?? null;
                        const text = formatCell(locale, k, v, na);
                        const tone = k === "delta" && typeof v === "number" ? (v > 0 ? "text-pos" : v < 0 ? "text-neg" : "") : "";
                        return (
                          <td key={c.key} className={`${k === "text" ? "" : "num"} ${row.strong ? "font-semibold" : ""} ${tone} ${v === null && k !== "text" ? "text-faint" : ""}`}>
                            {text}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {s.note && <p className="mt-3 text-[11.5px] text-faint">{s.note}</p>}
        </Card>
      ))}

      <Card title={t("rep.notes")}>
        <ul className="list-disc space-y-1 pl-5 text-[12px] text-muted">
          {report.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}
