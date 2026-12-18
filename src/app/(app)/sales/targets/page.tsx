import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { isYearMonth, todayInTz } from "@/lib/dates";
import { PageHeader } from "@/components/ui/PageHeader";
import { DemoBadge, EmptyState } from "@/components/ui/States";
import { UrlDate, UrlSelect } from "@/components/ui/SearchBox";
import { SalesTabs } from "../SalesTabs";
import { DeleteTarget, TargetForm } from "./TargetForm";

export const metadata: Metadata = { title: "Targets" };

export default async function TargetsPage({ searchParams }: PageProps<"/sales/targets">) {
  const user = await requirePermission("target", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const today = todayInTz((await getSettings())["business.timezone"]);
  const month = typeof sp.month === "string" && isYearMonth(sp.month) ? sp.month : today.slice(0, 7);
  const storeFilter = await storeIdFilter();
  const stores = await db.store.findMany({ where: { id: storeFilter, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const storeId = typeof sp.store === "string" && stores.some((s) => s.id === sp.store) ? sp.store : undefined;

  const [targets, categories, assignments] = await Promise.all([
    db.salesTarget.findMany({
      where: { storeId: storeId ?? storeFilter, month: new Date(`${month}-01T00:00:00Z`) },
      include: { store: true, category: true, staff: true },
      orderBy: [{ store: { name: "asc" } }, { scope: "asc" }, { metric: "asc" }],
    }),
    db.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }], select: { id: true, name: true } }),
    db.staffStoreAssignment.findMany({
      where: { storeId: { in: stores.map((s) => s.id) }, OR: [{ endDate: null }, { endDate: { gte: new Date(`${month}-01T00:00:00Z`) } }] },
      include: { staff: { select: { id: true, fullName: true } } },
    }),
  ]);
  const staffByStore: Record<string, { id: string; name: string }[]> = {};
  for (const a of assignments) (staffByStore[a.storeId] ??= []).push({ id: a.staff.id, name: a.staff.fullName });

  const fmtValue = (metric: string, v: string) =>
    metric === "NET_SALES" || metric === "ATV" ? fmtMoney(locale, v) : metric === "SCR" ? `${Number(v).toLocaleString(locale === "en" ? "en-GB" : "id-ID")}%` : Number(v).toLocaleString(locale === "en" ? "en-GB" : "id-ID", { maximumFractionDigits: 2 });
  const formProps = { stores, categories, staffByStore, defaults: { storeId: storeId ?? stores[0]?.id ?? "", month } };

  return (
    <>
      <PageHeader
        num="02"
        title={t("target.title")}
        subtitle={t("target.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m02"), href: "/sales" }, { label: t("sales.tabTargets") }]}
        actions={can(user, "target", "create") && stores.length > 0 && <TargetForm {...formProps} />}
      />
      <SalesTabs current="targets" t={t} show={{ traffic: can(user, "traffic", "view"), targets: true }} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <UrlSelect param="store" label={t("sales.store")} options={[{ value: "", label: `${t("sales.store")}: ${t("common.all")}` }, ...stores.map((s) => ({ value: s.id, label: s.name }))]} />
        <UrlDate param="month" label={t("target.month")} type="month" />
      </div>
      <div className="panel overflow-hidden">
        {targets.length === 0 ? (
          <EmptyState title={t("common.empty")} hint={can(user, "target", "create") ? t("common.emptyHint") : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("sales.store")}</th>
                  <th>{t("target.scope")}</th>
                  <th>{t("target.forWho")}</th>
                  <th>{t("target.metric")}</th>
                  <th className="num">{t("target.value")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {targets.map((tg) => (
                  <tr key={tg.id}>
                    <td className="font-semibold">{tg.store.name}</td>
                    <td>{t(`target.scope${tg.scope}`)}</td>
                    <td>{tg.category?.name ?? tg.staff?.fullName ?? "—"} {tg.isDemo && <DemoBadge />}</td>
                    <td>{t(`target.metric${tg.metric}`)}</td>
                    <td className="num font-semibold">{fmtValue(tg.metric, tg.value.toString())}</td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {can(user, "target", "edit") && (
                          <TargetForm
                            {...formProps}
                            target={{
                              id: tg.id,
                              storeId: tg.storeId,
                              month,
                              metric: tg.metric,
                              scope: tg.scope,
                              categoryId: tg.categoryId ?? "",
                              staffId: tg.staffId ?? "",
                              value: Number(tg.value).toString(),
                            }}
                          />
                        )}
                        {can(user, "target", "delete") && <DeleteTarget id={tg.id} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
