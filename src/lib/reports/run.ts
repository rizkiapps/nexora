import "server-only";
import type { CurrentUser } from "@/lib/auth/current";
import { resolveFilter } from "@/lib/kpi/filter";
import type { Locale, T } from "@/lib/i18n";
import { buildReport } from "./build";
import { describeInsight } from "./describe";
import { REPORT_KINDS, canUseReport, type ReportKind } from "./types";

type SP = Record<string, string | string[] | undefined>;

/** Reports this user may open: reports:view plus view on the module the data comes from. */
export const allowedKinds = (u: CurrentUser) => REPORT_KINDS.filter((k) => canUseReport(u.permissions, k, "view"));

export async function prepareReport(kind: ReportKind, sp: SP, u: CurrentUser, t: T, locale: Locale) {
  const f = await resolveFilter(sp, "month");
  const report = await buildReport(kind, { f, t, locale, userName: u.name, sp });
  const insights = report.insights.map((i) => ({ severity: i.severity, severityLabel: t(`notif.sev.${i.severity}` as never), text: describeInsight(i, t, locale) }));
  return { f, report, insights };
}

export const exportLabels = (t: T) => ({
  scope: t("rep.scope"),
  period: t("kpi.period"),
  generated: t("rep.generatedAt"),
  by: t("rep.generatedBy"),
  demo: t("rep.demoWarning"),
  insights: t("rep.insights"),
  notes: t("rep.notes"),
  severity: t("rep.severity"),
  page: t("rep.page"),
});
