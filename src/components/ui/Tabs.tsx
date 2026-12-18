import Link from "next/link";

/** URL-driven tabs (?tab=key), server-rendered. On narrow screens the row scrolls sideways instead of widening the page. */
export function Tabs({ tabs, current, base }: { tabs: { key: string; label: string; badge?: string }[]; current: string; base: string }) {
  return (
    <div role="tablist" className="mb-4 inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-panel p-1">
      {tabs.map((t) => {
        const active = t.key === current;
        return (
          <Link
            key={t.key}
            role="tab"
            aria-selected={active}
            href={`${base}?tab=${t.key}`}
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[13px] font-semibold ${
              active ? "bg-[linear-gradient(180deg,#3a6cf0,#1d47c2)] text-white shadow" : "text-muted hover:bg-panel-2 hover:text-fg"
            }`}
          >
            {t.label}
            {t.badge && <span className={`text-[10px] ${active ? "text-white/80" : "text-faint"}`}>{t.badge}</span>}
          </Link>
        );
      })}
    </div>
  );
}
