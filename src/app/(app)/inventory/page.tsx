import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { isoDate, todayInTz } from "@/lib/dates";
import { addDays, daysBetween } from "@/lib/kpi/periods";
import { classifyStock, suggestedReorder, type StockClass } from "@/lib/ops-rules";
import { periodSummary, stockOnHand, unitsSold } from "@/lib/inventory";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { UrlDate, UrlSelect } from "@/components/ui/SearchBox";
import { CountForm, MovementForm, PolicyForm } from "./InvForms";

export const metadata: Metadata = { title: "Inventory Intelligence" };

const CLS_BADGE: Record<StockClass, string> = { NO_DATA: "badge-muted", OUT: "badge-neg", LOW: "badge-warn", SLOW: "badge-gold", FAST: "badge-pos", OK: "badge-muted" };
const TABS = ["stock", "period", "movements", "analysis"] as const;

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const user = await requirePermission("inventory", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as (typeof TABS)[number]) : "stock";
  const s = await getSettings();
  const today = todayInTz(s["business.timezone"]);
  const stores = await db.store.findMany({ where: { id: await storeIdFilter(), isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const storeId = typeof sp.store === "string" && stores.some((x) => x.id === sp.store) ? sp.store : stores[0]?.id;

  const header = (
    <>
      <PageHeader
        num="11"
        title={t("nav.m11")}
        subtitle={s["inventory.deductOnSale"] ? t("inv.deductOn") : t("inv.deductOff")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.m11") }]}
      />
      <Tabs base="/inventory" current={tab} tabs={TABS.map((x) => ({ key: x, label: t(`inv.tab.${x}` as never) }))} />
    </>
  );
  if (!storeId) return (<>{header}<div className="panel"><EmptyState title={t("common.empty")} /></div></>);
  const storeSelect = <UrlSelect param="store" label={t("sales.store")} options={stores.map((x) => ({ value: x.id, label: x.name }))} />;
  const products = await db.product.findMany({ where: { status: "ACTIVE" }, include: { category: { select: { name: true } } }, orderBy: [{ category: { sortOrder: "asc" } }, { sku: "asc" }] });

  if (tab === "stock" || tab === "analysis") {
    const window = Number(s["inventory.salesWindowDays"]);
    const from = addDays(today, -(window - 1));
    const [onHand, sold, policies] = await Promise.all([stockOnHand(storeId), unitsSold(storeId, from, today), db.stockPolicy.findMany({ where: { storeId } })]);
    const pol = new Map(policies.map((p) => [p.productId, p]));
    const th = { slowCoverDays: Number(s["inventory.slowCoverDays"]), fastCoverDays: Number(s["inventory.fastCoverDays"]) };
    const rows = products.map((p) => {
      const oh = onHand.get(p.id);
      const pl = pol.get(p.id);
      const c = classifyStock({ hasMovements: !!oh, onHand: oh?.onHand ?? 0, minStock: pl?.minStock ?? null, soldInWindow: sold.get(p.id) ?? 0, windowDays: window }, th);
      const age = oh?.lastReceipt ? daysBetween({ from: oh.lastReceipt, to: today }) - 1 : null;
      return { p, oh, pl, sold: sold.get(p.id) ?? 0, ...c, age, reorder: pl && oh ? suggestedReorder(oh.onHand, pl.minStock, pl.reorderQty) : 0 };
    });
    const tracked = rows.filter((r) => r.oh);
    const inStock = tracked.filter((r) => (r.oh?.onHand ?? 0) > 0).length;

    if (tab === "analysis") {
      const count = (c: StockClass) => rows.filter((r) => r.cls === c).length;
      const list = (cls: StockClass[], title: string, hint: string) => {
        const rs = rows.filter((r) => cls.includes(r.cls)).sort((a, b) => (b.coverDays ?? 9999) - (a.coverDays ?? 9999));
        return (
          <section className="panel overflow-hidden">
            <div className="border-b border-line px-5 py-3">
              <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-muted">{title}</h2>
              <p className="text-[12px] text-faint">{hint}</p>
            </div>
            {rs.length === 0 ? (
              <EmptyState title={t("common.empty")} />
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>{t("product.name")}</th>
                      <th className="num">{t("inv.onHand")}</th>
                      <th className="num">{t("inv.soldWindow", { n: window })}</th>
                      <th className="num">{t("inv.cover")}</th>
                      <th className="num">{t("inv.age")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rs.map((r) => (
                      <tr key={r.p.id}>
                        <td className="font-mono text-[12.5px]">{r.p.sku}</td>
                        <td>{r.p.name}</td>
                        <td className="num">{r.oh?.onHand}</td>
                        <td className="num">{r.sold}</td>
                        <td className="num">{r.coverDays === null ? "∞" : t("inv.days", { n: r.coverDays })}</td>
                        <td className="num">{r.age === null ? "—" : t("inv.days", { n: r.age })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      };
      return (
        <>
          {header}
          <div className="mb-4">{storeSelect}</div>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              [t("inv.availability"), tracked.length ? `${((inStock / tracked.length) * 100).toFixed(0)}%` : t("common.na"), t("inv.availabilityHint", { n: inStock, total: tracked.length })],
              [t("cls.FAST"), String(count("FAST")), t("inv.fastHint", { n: th.fastCoverDays })],
              [t("cls.SLOW"), String(count("SLOW")), t("inv.slowHint", { n: th.slowCoverDays })],
              [t("cls.LOW"), String(count("LOW") + count("OUT")), t("inv.lowHint")],
              [t("cls.NO_DATA"), String(count("NO_DATA")), t("inv.noDataHint")],
            ].map(([k, v, h]) => (
              <div key={k} className="glass rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{k}</div>
                <div className="mt-1 text-[22px] font-semibold tabular-nums">{v}</div>
                <div className="text-[11px] text-faint">{h}</div>
              </div>
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            {list(["FAST"], t("inv.fastTitle"), t("inv.fastHint", { n: th.fastCoverDays }))}
            {list(["SLOW"], t("inv.slowTitle"), t("inv.slowExplain", { n: th.slowCoverDays, w: window }))}
          </div>
        </>
      );
    }

    return (
      <>
        {header}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {storeSelect}
          <span className="text-[12px] text-muted">{t("inv.availabilityHint", { n: inStock, total: tracked.length })}</span>
        </div>
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>{t("product.name")}</th>
                  <th className="num">{t("inv.onHand")}</th>
                  <th className="num">{t("inv.minStock")}</th>
                  <th>{t("common.status")}</th>
                  <th className="num">{t("inv.cover")}</th>
                  <th className="num">{t("inv.reorder")}</th>
                  <th>{t("inv.lastReceipt")}</th>
                  <th className="text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const label = `${r.p.sku} ${r.p.name}`;
                  return (
                    <tr key={r.p.id}>
                      <td className="font-mono text-[12.5px]">{r.p.sku}</td>
                      <td>
                        {r.p.name}
                        <div className="text-[11.5px] text-muted">{r.p.category.name}</div>
                      </td>
                      <td className="num font-semibold">{r.oh ? r.oh.onHand : <span className="text-faint">—</span>}</td>
                      <td className="num text-muted">{r.pl?.minStock ?? "—"}</td>
                      <td>
                        <span className={`badge ${CLS_BADGE[r.cls]}`}>{t(`cls.${r.cls}` as never)}</span>
                      </td>
                      <td className="num">{r.cls === "NO_DATA" ? "—" : r.coverDays === null ? "∞" : t("inv.days", { n: r.coverDays })}</td>
                      <td className="num">{r.reorder > 0 ? <span className="badge badge-warn">{r.reorder}</span> : "—"}</td>
                      <td className="text-[12.5px]">{r.oh?.lastReceipt ? fmtDate(locale, r.oh.lastReceipt) : "—"}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          {can(user, "inventory", "create") && <MovementForm storeId={storeId} productId={r.p.id} label={label} tracked={!!r.oh} />}
                          {can(user, "inventory", "edit") && r.oh && <CountForm storeId={storeId} productId={r.p.id} label={label} onHand={r.oh.onHand} />}
                          {can(user, "inventory", "edit") && <PolicyForm storeId={storeId} productId={r.p.id} label={label} minStock={r.pl?.minStock ?? null} reorderQty={r.pl?.reorderQty ?? null} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-3 text-[12px] text-muted">{t("inv.stockNote")}</p>
      </>
    );
  }

  if (tab === "period") {
    const from = typeof sp.from === "string" && isoDate(sp.from) ? sp.from : `${today.slice(0, 7)}-01`;
    const to = typeof sp.to === "string" && isoDate(sp.to) && sp.to <= today ? sp.to : today;
    const sum = await periodSummary(storeId, from, to);
    const byId = new Map(products.map((p) => [p.id, p]));
    return (
      <>
        {header}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {storeSelect}
          <UrlDate param="from" label={t("sales.filterFrom")} max={today} />
          <UrlDate param="to" label={t("sales.filterTo")} max={today} />
        </div>
        <div className="panel overflow-hidden">
          {sum.length === 0 ? (
            <EmptyState title={t("inv.noData")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>{t("product.name")}</th>
                    <th className="num">{t("inv.opening")}</th>
                    <th className="num">+ {t("inv.incoming")}</th>
                    <th className="num">− {t("inv.outgoing")}</th>
                    <th className="num">± {t("inv.adjustments")}</th>
                    <th className="num">= {t("inv.closing")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sum.map((r) => (
                    <tr key={r.productId}>
                      <td className="font-mono text-[12.5px]">{byId.get(r.productId)?.sku ?? "—"}</td>
                      <td>{byId.get(r.productId)?.name ?? "—"}</td>
                      <td className="num">{r.opening}</td>
                      <td className="num">{r.incoming}</td>
                      <td className="num">{r.outgoing}</td>
                      <td className="num">{r.adjustments}</td>
                      <td className="num font-semibold">{r.closing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="mt-3 text-[12px] text-muted">{t("inv.formula")}</p>
      </>
    );
  }

  // movements
  const type = typeof sp.type === "string" && sp.type ? sp.type : undefined;
  const moves = await db.stockMovement.findMany({
    where: { storeId, type: type as never },
    include: { product: { select: { sku: true, name: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 300,
  });
  return (
    <>
      {header}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {storeSelect}
        <UrlSelect
          param="type"
          label={t("people.type")}
          options={[{ value: "", label: `${t("people.type")}: ${t("common.all")}` }, ...["OPENING", "IN", "TRANSFER_IN", "OUT", "TRANSFER_OUT", "SALE", "SALE_REVERSAL", "ADJUSTMENT"].map((x) => ({ value: x, label: t(`mv.${x}` as never) }))]}
        />
      </div>
      <div className="panel overflow-hidden">
        {moves.length === 0 ? (
          <EmptyState title={t("inv.noData")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("people.date")}</th>
                  <th>SKU</th>
                  <th>{t("product.name")}</th>
                  <th>{t("people.type")}</th>
                  <th className="num">{t("inv.qty")}</th>
                  <th>{t("inv.reference")}</th>
                  <th>{t("staff.note")}</th>
                </tr>
              </thead>
              <tbody>
                {moves.map((m) => (
                  <tr key={m.id}>
                    <td>{fmtDate(locale, m.date)}</td>
                    <td className="font-mono text-[12.5px]">{m.product.sku}</td>
                    <td>{m.product.name}</td>
                    <td>{t(`mv.${m.type}` as never)}</td>
                    <td className={`num font-semibold ${m.quantity < 0 ? "text-neg" : "text-pos"}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                    <td className="text-[12.5px]">{m.transactionId ? <a href={`/sales/${m.transactionId}`} className="text-sapphire hover:underline">{t("inv.invoice")}</a> : (m.reference ?? "—")}</td>
                    <td className="wrap text-[12.5px] text-muted">{m.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="mt-3 text-[12px] text-muted">{t("inv.ledgerNote")}</p>
    </>
  );
}

