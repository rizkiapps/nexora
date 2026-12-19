"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Save, Upload } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/components/ui/Toaster";
import { importHistory, saveHistoryGrid } from "@/app/actions/history";

type Cat = { id: string; name: string };

/** Last year's sales per month × category for one store and year (blank = no data). */
export function HistoryGrid({
  storeId,
  year,
  months,
  categories,
  initial,
  canEdit,
  monthLabels,
}: {
  storeId: string;
  year: number;
  months: string[]; // YYYY-MM-01, only months up to today
  categories: Cat[];
  initial: Record<string, string>; // `${month}|${categoryId}` → net
  canEdit: boolean;
  monthLabels: Record<string, string>;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const [vals, setVals] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const nf = new Intl.NumberFormat(locale === "en" ? "en-GB" : "id-ID");
  const num = (s: string | undefined) => {
    if (!s) return 0;
    const n = Number(s.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };
  const rowTotal = (m: string) => categories.reduce((a, c) => a + num(vals[`${m}|${c.id}`]), 0);
  const colTotal = (c: string) => months.reduce((a, m) => a + num(vals[`${m}|${c}`]), 0);
  const grand = months.reduce((a, m) => a + rowTotal(m), 0);

  const save = () =>
    start(async () => {
      const cells = months.flatMap((m) => categories.map((c) => ({ month: m, categoryId: c.id, net: vals[`${m}|${c.id}`] ?? "" })));
      const r = await saveHistoryGrid(storeId, year, cells);
      if (r.ok) {
        toast(t("common.saved"));
        setDirty(false);
        router.refresh();
      } else toast(t((r.error ?? Object.values(r.fieldErrors ?? {})[0] ?? "common.error") as never), "error");
    });

  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{t("history.month")}</th>
              {categories.map((c) => (
                <th key={c.id} className="num min-w-[9rem]">
                  {c.name}
                </th>
              ))}
              <th className="num">{t("common.total")}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m}>
                <td className="font-semibold">{monthLabels[m]}</td>
                {categories.map((c) => {
                  const k = `${m}|${c.id}`;
                  return (
                    <td key={c.id}>
                      <input
                        className="input text-right tabular-nums"
                        inputMode="numeric"
                        value={vals[k] ?? ""}
                        placeholder="—"
                        disabled={!canEdit}
                        aria-label={`${monthLabels[m]} ${c.name}`}
                        onChange={(e) => {
                          setVals((v) => ({ ...v, [k]: e.target.value }));
                          setDirty(true);
                        }}
                      />
                    </td>
                  );
                })}
                <td className="num font-semibold">{rowTotal(m) ? nf.format(rowTotal(m)) : "—"}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-line">
              <td className="font-bold">{t("common.total")}</td>
              {categories.map((c) => (
                <td key={c.id} className="num font-semibold">
                  {colTotal(c.id) ? nf.format(colTotal(c.id)) : "—"}
                </td>
              ))}
              <td className="num font-bold">{grand ? nf.format(grand) : "—"}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
          <p className="text-[12px] text-muted">{t("history.gridHint")}</p>
          <button type="button" className="btn btn-primary" onClick={save} disabled={pending || !dirty}>
            <Save size={15} /> {pending ? t("common.saving") : t("common.save")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Excel round trip: download the template (pre-filled), edit, import. */
export function HistoryImport({ year, canEdit }: { year: number; canEdit: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [issues, setIssues] = useState<{ row: number; key: string; value?: string }[]>([]);

  const upload = (file: File) =>
    start(async () => {
      setIssues([]);
      const fd = new FormData();
      fd.set("file", file);
      const r = await importHistory(fd);
      if (ref.current) ref.current.value = "";
      if (r.ok) {
        toast(t("history.imported", { n: r.saved }));
        router.refresh();
      } else if (r.issues) setIssues(r.issues);
      else toast(t((r.error ?? "common.error") as never), "error");
    });

  return (
    <div className="panel mb-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <a className="btn" href={`/api/history/template?year=${year}`} download>
          <Download size={15} /> {t("history.download", { year })}
        </a>
        {canEdit && (
          <>
            <input ref={ref} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <button type="button" className="btn btn-primary" onClick={() => ref.current?.click()} disabled={pending}>
              <Upload size={15} /> {pending ? t("common.saving") : t("history.import")}
            </button>
          </>
        )}
      </div>
      <p className="mt-2 text-[12px] text-muted">{t("history.importHint")}</p>
      {issues.length > 0 && (
        <div className="mt-3 rounded-lg border border-[color:var(--neg)] p-3 text-[12.5px]">
          <p className="mb-1 font-semibold text-neg">{t("history.issues")}</p>
          <ul className="list-disc pl-5">
            {issues.map((x, i) => (
              <li key={i}>
                {t("history.row", { n: x.row })}: {t(x.key as never)}
                {x.value ? ` (${x.value})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
