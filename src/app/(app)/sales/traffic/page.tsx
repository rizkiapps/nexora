import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { dateFromIso, daysOfMonth, isYearMonth, todayInTz } from "@/lib/dates";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { UrlDate, UrlSelect } from "@/components/ui/SearchBox";
import { SalesTabs } from "../SalesTabs";
import { TrafficGrid } from "./TrafficGrid";

export const metadata: Metadata = { title: "Traffic" };

export default async function TrafficPage({ searchParams }: PageProps<"/sales/traffic">) {
  const user = await requirePermission("traffic", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const today = todayInTz((await getSettings())["business.timezone"]);
  const month = typeof sp.month === "string" && isYearMonth(sp.month) ? sp.month : today.slice(0, 7);
  const stores = await db.store.findMany({ where: { id: await storeIdFilter(), isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const storeId = typeof sp.store === "string" && stores.some((s) => s.id === sp.store) ? sp.store : stores[0]?.id;

  const header = (
    <>
      <PageHeader
        num="02"
        title={t("traffic.title")}
        subtitle={t("traffic.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m02"), href: "/sales" }, { label: t("sales.tabTraffic") }]}
      />
      <SalesTabs current="traffic" t={t} show={{ traffic: true, targets: can(user, "target", "view") }} />
    </>
  );
  if (!storeId) return (<>{header}<div className="panel"><EmptyState title={t("common.empty")} /></div></>);

  const days = daysOfMonth(month);
  const range = { gte: dateFromIso(days[0]), lte: dateFromIso(days[days.length - 1]) };
  const [traffic, invoices] = await Promise.all([
    db.dailyTraffic.findMany({ where: { storeId, date: range } }),
    db.transaction.groupBy({ by: ["date"], where: { storeId, date: range, status: "COMPLETED" }, _count: true }),
  ]);
  const tMap = new Map(traffic.map((r) => [r.date.toISOString().slice(0, 10), r.count]));
  const iMap = new Map(invoices.map((r) => [r.date.toISOString().slice(0, 10), r._count]));
  const loc = locale === "en" ? "en-GB" : "id-ID";

  return (
    <>
      {header}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <UrlSelect param="store" label={t("sales.store")} options={stores.map((s) => ({ value: s.id, label: s.name }))} />
        <UrlDate param="month" label={t("traffic.month")} type="month" max={today.slice(0, 7)} />
      </div>
      <TrafficGrid
        key={`${storeId}-${month}`}
        storeId={storeId}
        today={today}
        readOnly={!can(user, "traffic", "create")}
        days={days.map((d) => {
          const dt = dateFromIso(d);
          return {
            date: d,
            label: new Intl.DateTimeFormat(loc, { day: "2-digit", month: "short", timeZone: "UTC" }).format(dt),
            weekday: new Intl.DateTimeFormat(loc, { weekday: "long", timeZone: "UTC" }).format(dt),
            count: tMap.get(d) ?? null,
            invoices: iMap.get(d) ?? 0,
          };
        })}
      />
    </>
  );
}
