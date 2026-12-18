/**
 * Business rule defaults. Stored in app_settings and editable in Settings.
 * Every KPI, report and export reads these through getSettings() so they stay consistent.
 * Rules that later phases depend on are defined now so the definitions are explicit, not assumed.
 */
export const DEFAULT_SETTINGS = {
  "business.timezone": "Asia/Jakarta",
  /** 0 = Sunday, 1 = Monday, 6 = Saturday */
  "business.weekStart": 1,
  /** 1..12: first month of the fiscal year */
  "business.fiscalYearStartMonth": 1,
  "business.currency": "IDR",
  /** Phase 2/3 rules, recorded explicitly: */
  "sales.voidedExcluded": true, // voided/cancelled invoices are excluded from every KPI
  "sales.netSalesDefinition": "GROSS_MINUS_DISCOUNT", // Net = Qty × Unit Price − Discount
  "kpi.eptDefinition": "NET_SALES_PER_TRAFFIC", // EPT = Net Sales / Traffic (configurable)
  "kpi.aurDefinition": "NET_SALES_PER_UNIT", // AUR = Net Sales / Units (configurable)
  /** LFL: a store is comparable for a period when it was open for the full equivalent
   *  period last year AND at least this many months before the start of that period. */
  "lfl.minMonthsOpen": 12,
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;
