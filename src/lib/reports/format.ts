import { fmtNum, fmtPct, fmtRp } from "@/lib/kpi/format";
import type { Locale } from "@/lib/i18n";
import type { Cell, Column, NumKind, Row } from "./types";

/** Effective number kind of a cell: the column's kind, or the row's for "row" columns. */
export function cellKind(col: Column, row: Row): NumKind | "text" {
  if (col.kind === "row") return row.kind ?? "int";
  return col.kind;
}

/** Text shown on screen and in the PDF. Missing values (null) read "N/A"; "" means "not applicable" and stays blank. */
export function formatCell(locale: Locale, kind: NumKind | "text", v: Cell, na: string): string {
  if (v === null || v === undefined) return kind === "text" ? "" : na;
  if (typeof v === "string") return v;
  switch (kind) {
    case "money":
      return fmtRp(locale, v) ?? na;
    case "int":
      return fmtNum(locale, v) ?? na;
    case "dec1":
      return fmtNum(locale, v, 1) ?? na;
    case "dec2":
      return fmtNum(locale, v, 2) ?? na;
    case "pct":
      return fmtPct(locale, v, 1) ?? na;
    case "delta": {
      if (!Number.isFinite(v)) return na;
      const body = fmtPct(locale, Math.abs(v), 1) ?? na;
      return /[1-9]/.test(body) ? `${v > 0 ? "+" : "-"}${body}` : body;
    }
    default:
      return String(v);
  }
}
