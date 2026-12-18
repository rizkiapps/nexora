import type { AnalyticsFilter } from "@/lib/kpi/filter";
import { PeriodFilter } from "./PeriodFilter";

/** Server wrapper: feeds the resolved filter into the client filter row. */
export function FilterBar({ f, hideStore, types }: { f: AnalyticsFilter; hideStore?: boolean; types?: Parameters<typeof PeriodFilter>[0]["types"] }) {
  return (
    <PeriodFilter
      stores={f.stores.map((s) => ({ id: s.id, name: s.name }))}
      today={f.today}
      hideStore={hideStore}
      types={types}
      current={{
        store: f.storeId ?? "",
        period: f.period.type,
        date: f.period.type === "custom" ? f.today : f.period.current.from <= f.today ? anchorOf(f) : f.today,
        from: f.period.current.from,
        to: f.period.current.to,
      }}
    />
  );
}

/** The anchor shown in the date box: the period's last measured day. */
const anchorOf = (f: AnalyticsFilter) => f.period.current.to;
