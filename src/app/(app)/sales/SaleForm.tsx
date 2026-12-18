"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, UserPlus } from "lucide-react";
import { createSale, updateSale, type SalePayload } from "@/app/actions/sales";
import { createStaff } from "@/app/actions/staff";
import { ErrorState } from "@/components/ui/States";
import { toast } from "@/components/ui/Toaster";
import { useErr, useT } from "@/lib/i18n/client";
import { fmtMoney } from "@/lib/i18n";
import { parsePrice } from "@/lib/money";
import { computeLine, fromCents, resolveDiscount, sumInvoice, type LineResult } from "@/lib/sales-calc";
import { CUSTOMER_TYPES } from "@/lib/countries";

export type SaleFormData = {
  stores: { id: string; name: string; code: string }[];
  assignments: { staffId: string; name: string; storeId: string; start: string; end: string | null }[];
  products: { id: string; sku: string; name: string; price: number; category: string }[];
  today: string;
  canCreateStaff: boolean;
  /** Built on the server so names match between server and browser render. */
  countries: { code: string; name: string }[];
};

export type SaleInitial = {
  id: string;
  storeId: string;
  date: string;
  invoiceNo: string;
  salespersonId: string;
  customer: { country: string; city: string; type: string; name: string; phone: string };
  notes: string;
  items: { productId: string; sku: string; quantity: string; unitPrice: string; discount: string }[];
};

type Row = { key: number; productId: string; skuText: string; quantity: string; unitPrice: string; discount: string };

let rowSeq = 0;
const emptyRow = (): Row => ({ key: ++rowSeq, productId: "", skuText: "", quantity: "1", unitPrice: "", discount: "" });

export function SaleForm({ data, initial }: { data: SaleFormData; initial?: SaleInitial }) {
  const { t, locale } = useT();
  const err = useErr();
  const router = useRouter();
  const [pending, start] = useTransition();

  const [storeId, setStoreId] = useState(initial?.storeId ?? (data.stores.length === 1 ? data.stores[0].id : ""));
  const [date, setDate] = useState(initial?.date ?? data.today);
  const [invoiceNo, setInvoiceNo] = useState(initial?.invoiceNo ?? "");
  const [salespersonId, setSalespersonId] = useState(initial?.salespersonId ?? "");
  const [customer, setCustomer] = useState(initial?.customer ?? { country: "", city: "", type: "", name: "", phone: "" });
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(
    initial?.items.map((i) => ({ key: ++rowSeq, productId: i.productId, skuText: i.sku, quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount })) ?? [emptyRow()],
  );
  const [extraStaff, setExtraStaff] = useState<SaleFormData["assignments"]>([]);
  const [newStaffName, setNewStaffName] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string>();

  const bySku = useMemo(() => new Map(data.products.map((p) => [p.sku.toUpperCase(), p])), [data.products]);
  const byId = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);
  const countries = data.countries;

  // Salespeople assigned to the chosen store on the chosen date.
  const salespeople = useMemo(() => {
    const all = [...data.assignments, ...extraStaff];
    const seen = new Set<string>();
    return all
      .filter((a) => a.storeId === storeId && a.start <= date && (a.end === null || a.end >= date))
      .filter((a) => (seen.has(a.staffId) ? false : (seen.add(a.staffId), true)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.assignments, extraStaff, storeId, date]);

  // Live calculation with the same functions the server uses.
  const computed = rows.map((r) => {
    const price = parsePrice(r.unitPrice);
    const gross = (Number(r.quantity) || 0) * (Number.isFinite(price) ? price : 0);
    const discount = resolveDiscount(r.discount, gross, parsePrice);
    const res = computeLine({ quantity: Number(r.quantity), unitPrice: price, discount: Number.isNaN(discount) ? -1 : discount });
    return { res, discount };
  });
  const okLines = computed.flatMap((c) => (c.res.ok ? [c.res.line] : [])) as LineResult[];
  const totals = sumInvoice(okLines);

  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function pickProduct(row: Row, text: string) {
    const sku = text.split(" — ")[0].trim().toUpperCase();
    const p = bySku.get(sku);
    if (p) setRow(row.key, { skuText: p.sku, productId: p.id, unitPrice: row.productId === p.id && row.unitPrice ? row.unitPrice : String(p.price) });
    else setRow(row.key, { skuText: text, productId: "" });
  }

  function addStaff() {
    if (!newStaffName?.trim() || !storeId) return;
    const fd = new FormData();
    fd.set("fullName", newStaffName.trim());
    fd.set("storeId", storeId);
    fd.set("startDate", date);
    start(async () => {
      const r = await createStaff(undefined, fd);
      if (r.ok && r.id) {
        setExtraStaff((xs) => [...xs, { staffId: r.id!, name: newStaffName.trim(), storeId, start: date, end: null }]);
        setSalespersonId(r.id);
        setNewStaffName(null);
        toast(t("common.saved"));
      } else if (!r.ok) toast(err(r.error ?? Object.values(r.fieldErrors ?? {})[0]) ?? t("common.error"), "error");
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const filled = rows.filter((r) => r.productId || r.skuText);
    const payload: SalePayload = {
      storeId,
      date,
      invoiceNo,
      salespersonId,
      customer,
      notes,
      items: filled.map((r) => {
        const price = parsePrice(r.unitPrice);
        const gross = (Number(r.quantity) || 0) * price;
        const d = resolveDiscount(r.discount, gross, parsePrice);
        return { productId: r.productId, quantity: Number(r.quantity), unitPrice: Number.isFinite(price) ? price : -1, discount: Number.isNaN(d) ? -1 : d };
      }),
    };
    // Field errors for items refer to the index among *filled* rows; map them back to row keys.
    const keyOf = filled.map((r) => r.key);
    start(async () => {
      const r = initial ? await updateSale(initial.id, payload) : await createSale(payload);
      if (r.ok) {
        toast(t("common.saved"));
        router.push(`/sales/${r.id}`);
        return;
      }
      setFormError(err(r.error));
      const fe: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(r.fieldErrors ?? {})) {
        const m = k.match(/^items\.(\d+)\.(\w+)$/);
        fe[m ? `row.${keyOf[Number(m[1])]}.${m[2]}` : k] = err(v);
      }
      setErrors(fe);
      if (!r.error && Object.keys(fe).length === 0) setFormError(t("common.error"));
    });
  }

  const money = (cents: number) => fmtMoney(locale, fromCents(cents));
  const inv = (k: string) => (errors[k] ? { "aria-invalid": true as const } : {});

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {formError && <ErrorState title={formError} />}

      {/* Header */}
      <section className="panel grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label" htmlFor="storeId">
            {t("sales.store")} <span className="text-neg">*</span>
          </label>
          <select id="storeId" className="input" value={storeId} onChange={(e) => { setStoreId(e.target.value); setSalespersonId(""); }} {...inv("storeId")}>
            <option value="">—</option>
            {data.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          {errors.storeId && <p className="field-error">{errors.storeId}</p>}
        </div>
        <div>
          <label className="label" htmlFor="date">
            {t("sales.date")} <span className="text-neg">*</span>
          </label>
          <input id="date" type="date" className="input" max={data.today} value={date} onChange={(e) => setDate(e.target.value)} {...inv("date")} />
          {errors.date && <p className="field-error">{errors.date}</p>}
        </div>
        <div>
          <label className="label" htmlFor="invoiceNo">
            {t("sales.invoiceNo")} <span className="text-neg">*</span>
          </label>
          <input id="invoiceNo" className="input font-mono" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} maxLength={40} autoComplete="off" {...inv("invoiceNo")} />
          {errors.invoiceNo && <p className="field-error">{errors.invoiceNo}</p>}
        </div>
        <div>
          <label className="label" htmlFor="salespersonId">
            {t("sales.salesperson")} <span className="text-neg">*</span>
          </label>
          {newStaffName === null ? (
            <div className="flex gap-2">
              <select id="salespersonId" className="input" value={salespersonId} onChange={(e) => setSalespersonId(e.target.value)} disabled={!storeId} {...inv("salespersonId")}>
                <option value="">{storeId && salespeople.length === 0 ? t("sales.noStaff") : "—"}</option>
                {salespeople.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name}
                  </option>
                ))}
              </select>
              {data.canCreateStaff && (
                <button type="button" className="btn btn-icon" title={t("sales.newSalesperson")} aria-label={t("sales.newSalesperson")} disabled={!storeId} onClick={() => setNewStaffName("")}>
                  <UserPlus size={15} />
                </button>
              )}
            </div>
          ) : (
            <div className="flex gap-2">
              <input className="input" placeholder={t("sales.newSalespersonName")} value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} autoFocus maxLength={120} />
              <button type="button" className="btn btn-primary" disabled={pending || !newStaffName.trim()} onClick={addStaff}>
                {t("common.add")}
              </button>
              <button type="button" className="btn" onClick={() => setNewStaffName(null)}>
                {t("common.cancel")}
              </button>
            </div>
          )}
          {errors.salespersonId ? <p className="field-error">{errors.salespersonId}</p> : <p className="hint">{t("sales.salespersonHint")}</p>}
        </div>
      </section>

      {/* Items */}
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-[14px] font-semibold">
            {t("sales.items")} <span className="text-neg">*</span>
          </h2>
          <span className="text-[12px] text-muted">{t("sales.discountHint")}</span>
        </div>
        {errors.items && <p className="field-error px-5 pt-3">{errors.items}</p>}
        <datalist id="product-list">
          {data.products.map((p) => (
            <option key={p.id} value={`${p.sku} — ${p.name}`} />
          ))}
        </datalist>
        {/* Phones: one card per line item instead of a wide table. */}
        <ul className="divide-y divide-line md:hidden">
          {rows.map((r, i) => {
            const c = computed[i];
            const p = byId.get(r.productId);
            const e = (f: string) => errors[`row.${r.key}.${f}`];
            const localErr = !c.res.ok && (r.productId || r.skuText) ? c.res.error : null;
            return (
              <li key={r.key} className="space-y-3 p-4">
                <div className="flex items-start gap-2">
                  <span className="pt-2.5 text-[12px] text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <input
                      className="input font-mono"
                      list="product-list"
                      value={p ? `${p.sku} — ${p.name}` : r.skuText}
                      onChange={(ev) => pickProduct(r, ev.target.value)}
                      aria-label={`${t("sales.product")} ${i + 1}`}
                      aria-invalid={!!e("productId") || (!!r.skuText && !r.productId) || undefined}
                    />
                    {p && <div className="hint">{p.category}</div>}
                    {r.skuText && !r.productId && <p className="field-error">{t("sales.noProductMatch")}</p>}
                    {e("productId") && <p className="field-error">{e("productId")}</p>}
                  </div>
                  <button type="button" className="btn btn-icon btn-ghost btn-sm mt-1" aria-label={`${t("common.remove")} ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid grid-cols-[4.5rem_1fr_1fr] gap-2">
                  <label className="block">
                    <span className="label">{t("sales.qty")}</span>
                    <input className="input text-right" inputMode="numeric" value={r.quantity} onChange={(ev) => setRow(r.key, { quantity: ev.target.value })} aria-invalid={!!e("quantity") || localErr === "qty" || undefined} />
                  </label>
                  <label className="block">
                    <span className="label">{t("sales.unitPrice")}</span>
                    <input className="input text-right" inputMode="decimal" value={r.unitPrice} onChange={(ev) => setRow(r.key, { unitPrice: ev.target.value })} aria-invalid={!!e("unitPrice") || localErr === "price" || undefined} />
                  </label>
                  <label className="block">
                    <span className="label">{t("sales.discount")}</span>
                    <input className="input text-right" value={r.discount} placeholder="0" onChange={(ev) => setRow(r.key, { discount: ev.target.value })} aria-invalid={!!e("discount") || localErr === "discount" || undefined} />
                  </label>
                </div>
                {(e("discount") || localErr === "discount") && <p className="field-error">{e("discount") ?? t("sales.line_discount")}</p>}
                <div className="flex justify-between text-[13px]">
                  <span className="text-muted">
                    {t("sales.gross")} {c.res.ok ? money(c.res.line.grossCents) : "—"}
                  </span>
                  <span className="font-semibold">
                    {t("sales.net")} {c.res.ok ? money(c.res.line.netCents) : "—"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="table">
            <thead>
              <tr>
                <th className="w-8">#</th>
                <th className="min-w-[18rem]">{t("sales.product")}</th>
                <th className="w-20">{t("sales.qty")}</th>
                <th className="w-36">{t("sales.unitPrice")}</th>
                <th className="w-32">{t("sales.discount")}</th>
                <th className="num w-32">{t("sales.gross")}</th>
                <th className="num w-32">{t("sales.net")}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const c = computed[i];
                const p = byId.get(r.productId);
                const e = (f: string) => errors[`row.${r.key}.${f}`];
                const localErr = !c.res.ok && (r.productId || r.skuText) ? c.res.error : null;
                return (
                  <tr key={r.key} className="align-top">
                    <td className="pt-4 text-muted">{i + 1}</td>
                    <td className="wrap">
                      <input
                        className="input font-mono"
                        list="product-list"
                        value={p ? `${p.sku} — ${p.name}` : r.skuText}
                        onChange={(ev) => pickProduct(r, ev.target.value)}
                        aria-label={`${t("sales.product")} ${i + 1}`}
                        aria-invalid={!!e("productId") || (!!r.skuText && !r.productId) || undefined}
                      />
                      {p && <div className="hint">{p.category}</div>}
                      {r.skuText && !r.productId && <p className="field-error">{t("sales.noProductMatch")}</p>}
                      {e("productId") && <p className="field-error">{e("productId")}</p>}
                    </td>
                    <td>
                      <input className="input min-w-[4.5rem] text-right" inputMode="numeric" value={r.quantity} onChange={(ev) => setRow(r.key, { quantity: ev.target.value })} aria-label={`${t("sales.qty")} ${i + 1}`} aria-invalid={!!e("quantity") || localErr === "qty" || undefined} />
                    </td>
                    <td>
                      <input className="input min-w-[8.5rem] text-right" inputMode="decimal" value={r.unitPrice} onChange={(ev) => setRow(r.key, { unitPrice: ev.target.value })} aria-label={`${t("sales.unitPrice")} ${i + 1}`} aria-invalid={!!e("unitPrice") || localErr === "price" || undefined} />
                    </td>
                    <td>
                      <input className="input min-w-[7.5rem] text-right" value={r.discount} placeholder="0" onChange={(ev) => setRow(r.key, { discount: ev.target.value })} aria-label={`${t("sales.discount")} ${i + 1}`} aria-invalid={!!e("discount") || localErr === "discount" || undefined} />
                      {(e("discount") || localErr === "discount") && <p className="field-error">{e("discount") ?? t("sales.line_discount")}</p>}
                    </td>
                    <td className="num pt-4">{c.res.ok ? money(c.res.line.grossCents) : "—"}</td>
                    <td className="num pt-4 font-semibold">{c.res.ok ? money(c.res.line.netCents) : "—"}</td>
                    <td className="pt-2">
                      <button type="button" className="btn btn-icon btn-ghost btn-sm" aria-label={`${t("common.remove")} ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-line p-5">
          <button type="button" className="btn" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
            <Plus size={15} /> {t("sales.addItem")}
          </button>
          <dl className="grid min-w-[260px] grid-cols-2 gap-x-6 gap-y-1 text-[13.5px]">
            <dt className="text-muted">{t("sales.units")}</dt>
            <dd className="text-right tabular-nums">{totals.units}</dd>
            <dt className="text-muted">{t("sales.gross")}</dt>
            <dd className="text-right tabular-nums">{money(totals.grossCents)}</dd>
            <dt className="text-muted">{t("sales.discount")}</dt>
            <dd className="text-right tabular-nums">−{money(totals.discountCents)}</dd>
            <dt className="mt-1 border-t border-line pt-1 font-semibold">{t("sales.invoiceTotal")}</dt>
            <dd className="mt-1 border-t border-line pt-1 text-right text-[16px] font-bold tabular-nums text-gold">{money(totals.netCents)}</dd>
          </dl>
        </div>
      </section>

      {/* Customer + notes */}
      <section className="panel p-5">
        <h2 className="text-[14px] font-semibold">{t("sales.customer")}</h2>
        <p className="hint mb-4 !mt-0.5">{t("sales.customerOptional")}</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="label" htmlFor="c-country">{t("sales.country")}</label>
            <select id="c-country" className="input" value={customer.country} onChange={(e) => setCustomer({ ...customer, country: e.target.value })}>
              <option value="">—</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="c-city">{t("sales.city")}</label>
            <input id="c-city" className="input" value={customer.city} onChange={(e) => setCustomer({ ...customer, city: e.target.value })} maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="c-type">{t("sales.customerType")}</label>
            <select id="c-type" className="input" value={customer.type} onChange={(e) => setCustomer({ ...customer, type: e.target.value })}>
              <option value="">—</option>
              {CUSTOMER_TYPES.map((c) => (
                <option key={c} value={c}>
                  {t(`cust.${c}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="c-name">{t("sales.customerName")}</label>
            <input id="c-name" className="input" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} maxLength={120} />
          </div>
          <div>
            <label className="label" htmlFor="c-phone">{t("sales.phone")}</label>
            <input id="c-phone" className="input" inputMode="tel" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} maxLength={30} />
          </div>
        </div>
        <div className="mt-4">
          <label className="label" htmlFor="notes">{t("sales.notes")}</label>
          <textarea id="notes" className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </div>
      </section>

      <div className="sticky bottom-3 z-10 flex items-center justify-end gap-2">
        {/* The total stays visible while the bar floats over the summary. */}
        <span className="glass mr-auto whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-semibold tabular-nums">
          <span className="font-normal text-muted">
            <span className="sm:hidden">{t("common.total")}</span>
            <span className="hidden sm:inline">{t("sales.invoiceTotal")}</span>{" "}
          </span>
          {money(totals.netCents)}
        </span>
        <button type="button" className="btn glass" onClick={() => router.back()}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="btn btn-primary !h-10 whitespace-nowrap px-4 sm:px-6" disabled={pending}>
          {pending ? (
            t("common.saving")
          ) : (
            <>
              <span className="sm:hidden">{t("common.save")}</span>
              <span className="hidden sm:inline">{t("sales.save")}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
