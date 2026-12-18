import Link from "next/link";
import type { T } from "@/lib/i18n";

/** Sub-navigation of Sales Management. */
export function SalesTabs({ current, t, show }: { current: "transactions" | "traffic" | "targets"; t: T; show: { traffic: boolean; targets: boolean } }) {
  const tabs = [
    { key: "transactions", href: "/sales", label: t("sales.tabTransactions") },
    ...(show.traffic ? [{ key: "traffic", href: "/sales/traffic", label: t("sales.tabTraffic") }] : []),
    ...(show.targets ? [{ key: "targets", href: "/sales/targets", label: t("sales.tabTargets") }] : []),
  ];
  return (
    <div role="tablist" className="mb-4 inline-flex gap-1 rounded-xl border border-line bg-panel p-1">
      {tabs.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            role="tab"
            aria-selected={active}
            href={tab.href}
            className={`rounded-lg px-3.5 py-1.5 text-[13px] font-semibold ${active ? "bg-[linear-gradient(180deg,#3a6cf0,#1d47c2)] text-white shadow" : "text-muted hover:bg-panel-2 hover:text-fg"}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
