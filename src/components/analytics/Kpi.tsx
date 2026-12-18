import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

/**
 * Change indicator. Direction is shown by an arrow icon AND a sign, never by color alone.
 * `invert` for metrics where lower is better (e.g. discount rate).
 */
export function Delta({ value, label, invert, na }: { value: number | null; label: string; invert?: boolean; na: string }) {
  if (value === null || !Number.isFinite(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] text-faint">
        <Minus size={12} aria-hidden /> {na} <span className="font-normal">{label}</span>
      </span>
    );
  }
  const up = value > 0.05;
  const down = value < -0.05;
  const good = invert ? down : up;
  const bad = invert ? up : down;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  const sign = up ? "+" : "";
  return (
    <span className={`inline-flex items-center gap-1 text-[11.5px] font-semibold ${good ? "text-pos" : bad ? "text-neg" : "text-muted"}`}>
      <Icon size={13} aria-hidden />
      {sign}
      {value.toFixed(1)}% <span className="font-normal text-muted">{label}</span>
    </span>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  deltas,
  href,
  title,
}: {
  label: string;
  value: string | null;
  hint?: string;
  deltas?: React.ReactNode;
  href?: string;
  title?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
        <span title={title}>{label}</span>
      </div>
      <div className={`mt-1 font-[family-name:var(--font-display)] text-[22px] font-semibold tabular-nums leading-tight ${value === null ? "text-faint" : ""}`}>{value ?? "N/A"}</div>
      {deltas && <div className="mt-1 flex flex-col gap-0.5">{deltas}</div>}
      {hint && <div className="mt-1 text-[11px] text-faint">{hint}</div>}
    </>
  );
  const cls = "glass block rounded-2xl px-4 py-3.5";
  return href ? (
    <Link href={href} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-lg focus-ring`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Achievement bar: filled to min(achievement,100)%, with the number written beside it. */
export function AchievementBar({ value, label }: { value: number | null; label: string }) {
  const w = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="mb-1 flex justify-between text-[12px]">
        <span className="text-muted">{label}</span>
        <span className="font-semibold tabular-nums">{value === null ? "N/A" : `${value.toFixed(1)}%`}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-panel-2" role="progressbar" aria-valuenow={value ?? undefined} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

/**
 * Ranked horizontal bars (one series, one hue). Each row carries its value and
 * share as text, so the list doubles as its own table view.
 */
export function BarList({
  rows,
  empty,
}: {
  rows: { key: string; label: React.ReactNode; value: number; valueText: string; sub?: string; href?: string }[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-center text-[13px] text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const inner = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate">{r.label}</span>
              <span className="shrink-0 font-semibold tabular-nums">
                {r.valueText}
                {r.sub && <span className="ml-1.5 text-[11.5px] font-normal text-muted">{r.sub}</span>}
              </span>
            </div>
            <div className="h-2 rounded-full bg-panel-2">
              <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${max > 0 ? Math.max(1, (r.value / max) * 100) : 0}%` }} />
            </div>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link href={r.href} className="block rounded-md hover:bg-panel-2/60">
                {inner}
              </Link>
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Card({ title, action, children, className = "" }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`panel p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-muted">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
