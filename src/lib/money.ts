/**
 * Parse a price typed by a user. Accepts Indonesian ("1.250.000", "1.250.000,50")
 * and plain ("1250000", "1250000.5") formats. Returns NaN when it isn't a number.
 * Rule: if there is a comma, it is the decimal separator and dots are thousands;
 * if there are several dots (or a dot followed by exactly 3 digits at the end),
 * dots are thousands separators.
 */
export function parsePrice(input: string): number {
  const s = input.replace(/\s|Rp|IDR/gi, "").trim();
  if (s === "") return NaN;
  if (!/^-?[\d.,]+$/.test(s)) return NaN;
  let normalized: string;
  if (s.includes(",")) {
    if ((s.match(/,/g) ?? []).length > 1) return NaN;
    normalized = s.replace(/\./g, "").replace(",", ".");
  } else {
    const dots = (s.match(/\./g) ?? []).length;
    if (dots > 1 || /\.\d{3}$/.test(s)) normalized = s.replace(/\./g, "");
    else normalized = s;
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100) / 100;
}
