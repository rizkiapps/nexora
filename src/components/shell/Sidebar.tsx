"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell, BookOpen, Boxes, CalendarClock, ClipboardCheck, FileBarChart, Gauge, GitCompareArrows, Globe2, GraduationCap,
  History, LayoutDashboard, LayoutTemplate, Menu, Package, Receipt, Settings, Shapes, ShieldCheck, Store, Trophy, UserSearch, Users, X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/shell/Logo";

const ICONS: Record<string, LucideIcon> = {
  Bell, BookOpen, Boxes, CalendarClock, ClipboardCheck, FileBarChart, Gauge, GitCompareArrows, Globe2, GraduationCap,
  History, LayoutDashboard, LayoutTemplate, Package, Receipt, Settings, Shapes, ShieldCheck, Store, Trophy, UserSearch, Users,
};

export type SidebarItem = { href: string; label: string; icon: string; num?: string; soon?: string };
export type SidebarGroup = { title: string; items: SidebarItem[] };

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function Sidebar({ groups, menuLabel, tagline }: { groups: SidebarGroup[]; menuLabel: string; tagline: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex-1 overflow-y-auto px-3 pb-4">
      {groups.map((g, gi) => (
        <div key={g.title || gi} className="mt-4">
          {g.title && <div className="px-3 pb-1.5 text-[10.5px] font-bold tracking-[0.14em] uppercase text-faint">{g.title}</div>}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const Icon = ICONS[it.icon] ?? LayoutDashboard;
              const active = isActive(path, it.href);
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={`focus-ring group flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13px] transition-colors ${
                      active
                        ? "bg-[linear-gradient(180deg,rgb(255_255_255/0.22),rgb(255_255_255/0.04))] text-fg font-semibold shadow-[inset_0_0_0_1px_var(--border-strong)] dark:bg-[linear-gradient(180deg,rgb(255_255_255/0.1),rgb(255_255_255/0.02))]"
                        : "text-muted hover:text-fg hover:bg-panel-2/70"
                    }`}
                  >
                    <Icon size={16} className={active ? "text-gold" : "text-faint group-hover:text-fg"} aria-hidden />
                    <span className="flex-1 leading-tight">{it.label}</span>
                    {it.soon && <span className="text-[10px] font-semibold text-faint">{it.soon}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <button
        type="button"
        className="btn btn-icon btn-ghost lg:hidden fixed left-3 top-3 z-40"
        aria-label={menuLabel}
        onClick={() => setOpen(true)}
      >
        <Menu size={18} />
      </button>

      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}

      <aside
        className={`glass glass-strong fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col rounded-none border-y-0 border-l-0 transition-transform max-lg:bg-[var(--bg)] lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-2">
          <Link href="/" className="focus-ring rounded-lg">
            <Logo />
            <div className="mt-1 text-[10.5px] tracking-wide text-faint">{tagline}</div>
          </Link>
          <button type="button" className="btn btn-icon btn-ghost lg:hidden" aria-label="Close" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>
        {nav}
      </aside>
    </>
  );
}
