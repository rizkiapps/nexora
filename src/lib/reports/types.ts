/**
 * Report model shared by the Report Center page and the Excel / PDF exports.
 * A report is built once from saved data (see build.ts) and rendered three
 * ways, so the screen, the spreadsheet and the PDF always show the same numbers.
 */
import type { Resource } from "@/lib/permissions";
import type { Insight } from "./insights";

export const REPORT_KINDS = ["executive", "stores", "sales", "categories", "products", "staff", "customers", "inventory", "attendance", "people", "discipline"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** Each report also needs view permission on the module its data comes from. */
export const REPORT_RESOURCE: Record<ReportKind, Resource> = {
  executive: "dashboard",
  stores: "kpi",
  sales: "sales",
  categories: "category",
  products: "product",
  staff: "staff_performance",
  customers: "customer",
  inventory: "inventory",
  attendance: "discipline",
  people: "people_development",
  discipline: "discipline",
};

/** A report opens with reports:view (download: reports:export) plus view on its source module. */
export const canUseReport = (perms: ReadonlySet<string>, kind: ReportKind, action: "view" | "export") => perms.has(`reports:${action}`) && perms.has(`${REPORT_RESOURCE[kind]}:view`);

export const isReportKind = (v: unknown): v is ReportKind => typeof v === "string" && (REPORT_KINDS as readonly string[]).includes(v);

/** money = rupiah, int = count, dec1/dec2 = 1/2 decimals, pct = a percentage, delta = signed % change. "row" = use the row's own kind. */
export type NumKind = "money" | "int" | "dec1" | "dec2" | "pct" | "delta";
export type ColKind = "text" | NumKind | "row";

export type Column = { key: string; label: string; kind: ColKind };
export type Cell = string | number | null;
export type Row = { cells: Record<string, Cell>; kind?: NumKind; strong?: boolean };

export type Section = { id: string; title: string; columns: Column[]; rows: Row[]; total?: Row; note?: string };

export type Report = {
  kind: ReportKind;
  title: string;
  /** "All stores (3)" or the store name */
  scope: string;
  period: string;
  periodFrom: string;
  periodTo: string;
  generatedAt: string;
  generatedBy: string;
  /** true when any demo store / transaction is inside the report's scope */
  demo: boolean;
  sections: Section[];
  insights: Insight[];
  /** Definitions and data caveats printed under the report. */
  notes: string[];
};
