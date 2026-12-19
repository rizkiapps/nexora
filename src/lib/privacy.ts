/** Phone shown as "0812•••••789": enough to recognise a regular, not enough to copy. */
export function maskPhone(p: string | null): string | null {
  if (!p) return null;
  const s = p.replace(/\s+/g, "");
  return s.length <= 6 ? "•••" + s.slice(-2) : `${s.slice(0, 4)}${"•".repeat(Math.max(3, s.length - 7))}${s.slice(-3)}`;
}
