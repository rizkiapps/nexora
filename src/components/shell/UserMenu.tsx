"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { logout } from "@/app/actions/auth";

export function UserMenu({
  name,
  email,
  role,
  labels,
}: {
  name: string;
  email: string;
  role: string;
  labels: { settings: string; logout: string; signedInAs: string };
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="glass focus-ring flex items-center gap-2 rounded-full py-1 pl-1 pr-3"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[linear-gradient(135deg,#e6c67f,#b8924a)] text-[11px] font-bold text-[#1d1505]">
          {initials}
        </span>
        <span className="hidden sm:block text-left leading-tight">
          <span className="block text-[12.5px] font-semibold">{name}</span>
          <span className="block text-[11px] text-muted">{role}</span>
        </span>
        <ChevronDown size={14} className="text-muted" />
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 mt-2 w-64 p-2">
          <div className="px-3 py-2">
            <div className="text-[11px] text-muted">{labels.signedInAs}</div>
            <div className="truncate text-[13px] font-semibold">{email}</div>
          </div>
          <div className="my-1 h-px bg-line" />
          <Link role="menuitem" href="/settings" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] hover:bg-panel-2" onClick={() => setOpen(false)}>
            <Settings size={15} /> {labels.settings}
          </Link>
          <form action={logout}>
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-neg hover:bg-neg-soft">
              <LogOut size={15} /> {labels.logout}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
