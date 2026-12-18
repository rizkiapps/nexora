import "server-only";
import { db } from "@/lib/db";
import { getAccessibleStoreIds } from "@/lib/auth/current";
import { getSettings, type Settings } from "@/lib/settings";
import { todayInTz, isoDate } from "@/lib/dates";
import { PERIOD_TYPES, resolvePeriod, type Period, type PeriodType } from "./periods";
import type { KpiConventions } from "./formulas";

export type AnalyticsFilter = {
  /** Stores the query covers (selected store, or all accessible stores). */
  storeIds: string[];
  /** All stores the user may pick from. */
  stores: { id: string; name: string; code: string; openingDate: string | null; closingDate: string | null; isActive: boolean }[];
  storeId: string | null;
  period: Period;
  today: string;
  settings: Settings;
  conventions: KpiConventions;
  proration: "DAILY" | "NONE";
  /** Query string that reproduces this filter, for drill-down links. */
  qs: string;
};

type SP = Record<string, string | string[] | undefined>;
const str = (sp: SP, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);

/** Parse ?store=&period=&date=&from=&to= into an authorised, resolved filter. */
export async function resolveFilter(sp: SP, defaultType: PeriodType = "month"): Promise<AnalyticsFilter> {
  const settings = await getSettings();
  const today = todayInTz(settings["business.timezone"]);
  const access = await getAccessibleStoreIds();
  const stores = await db.store.findMany({
    where: access === "ALL" ? {} : { id: { in: access } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true, openingDate: true, closingDate: true, isActive: true },
  });
  const storeParam = str(sp, "store");
  const storeId = storeParam && stores.some((s) => s.id === storeParam) ? storeParam : null;

  const typeParam = str(sp, "period") as PeriodType | undefined;
  const type: PeriodType = typeParam && PERIOD_TYPES.includes(typeParam) ? typeParam : defaultType;
  const dateParam = str(sp, "date");
  const anchor = dateParam && isoDate(dateParam) && dateParam <= today ? dateParam : today;
  const from = str(sp, "from");
  const to = str(sp, "to");
  const custom = from && to && isoDate(from) && isoDate(to) ? { from: from > today ? today : from, to: to > today ? today : to } : undefined;
  const effectiveType = type === "custom" && !custom ? defaultType : type;

  const period = resolvePeriod(effectiveType, anchor, today, { weekStart: settings["business.weekStart"], fiscalYearStartMonth: settings["business.fiscalYearStartMonth"] }, custom);

  const q = new URLSearchParams();
  if (storeId) q.set("store", storeId);
  q.set("period", effectiveType);
  if (effectiveType === "custom") {
    q.set("from", period.current.from);
    q.set("to", period.current.to);
  } else if (anchor !== today) q.set("date", anchor);

  return {
    storeIds: storeId ? [storeId] : stores.map((s) => s.id),
    stores: stores.map((s) => ({
      ...s,
      openingDate: s.openingDate?.toISOString().slice(0, 10) ?? null,
      closingDate: s.closingDate?.toISOString().slice(0, 10) ?? null,
    })),
    storeId,
    period,
    today,
    settings,
    conventions: { ept: settings["kpi.eptDefinition"] as KpiConventions["ept"], aur: settings["kpi.aurDefinition"] as KpiConventions["aur"] },
    proration: (settings["kpi.targetProration"] as "DAILY" | "NONE") ?? "DAILY",
    qs: q.toString(),
  };
}
