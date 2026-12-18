import { Construction, Inbox, SearchX, TriangleAlert } from "lucide-react";

export function EmptyState({ title, hint, action, search }: { title: string; hint?: string; action?: React.ReactNode; search?: boolean }) {
  const Icon = search ? SearchX : Inbox;
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-line bg-panel-2 text-faint">
        <Icon size={22} />
      </div>
      <div className="font-semibold">{title}</div>
      {hint && <p className="mt-1 max-w-sm text-[13px] text-muted">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-neg/30 bg-neg-soft p-4 text-[13px]">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-neg" />
      <div>
        <div className="font-semibold text-neg">{title}</div>
        {detail && <div className="mt-0.5 text-muted">{detail}</div>}
      </div>
    </div>
  );
}

export function ComingSoon({ title, body }: { title: string; body: string }) {
  return (
    <div className="glass rounded-2xl p-10 text-center">
      <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gold-soft text-gold">
        <Construction size={26} />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-[13.5px] text-muted">{body}</p>
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="panel space-y-3 p-5" aria-busy="true">
      <div className="skeleton h-9 w-72" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-10 w-full" />
      ))}
    </div>
  );
}

export function DemoBadge({ label = "DEMO" }: { label?: string }) {
  return <span className="badge badge-demo">{label}</span>;
}

export function ActiveBadge({ active, labels }: { active: boolean; labels: { on: string; off: string } }) {
  return <span className={`badge ${active ? "badge-pos" : "badge-muted"}`}>{active ? labels.on : labels.off}</span>;
}
