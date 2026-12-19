"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search } from "lucide-react";

/** Search input bound to ?q= in the URL (debounced), so results are server-rendered and shareable. */
export function SearchBox({ placeholder, param = "q" }: { placeholder: string; param?: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [value, setValue] = useState(sp.get(param) ?? "");
  const [, start] = useTransition();

  useEffect(() => {
    const h = setTimeout(() => {
      const cur = sp.get(param) ?? "";
      if (cur === value) return;
      const next = new URLSearchParams(sp.toString());
      if (value) next.set(param, value);
      else next.delete(param);
      start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`));
    }, 300);
    return () => clearTimeout(h);
  }, [value, sp, param, path, router]);

  return (
    <div className="relative w-full sm:w-72">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
      <input
        type="search"
        className="input pl-9"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </div>
  );
}

/** Date or month input bound to a URL param (e.g. ?from=2026-12-01). */
export function UrlDate({ param, label, type = "date", max }: { param: string; label: string; type?: "date" | "month"; max?: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <label className="flex items-center gap-1.5 text-[12px] text-muted">
      {label}
      <input
        type={type}
        className="input w-auto"
        max={max}
        value={sp.get(param) ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(sp.toString());
          if (e.target.value) next.set(param, e.target.value);
          else next.delete(param);
          next.delete("page");
          router.replace(`${path}${next.size ? `?${next}` : ""}`);
        }}
      />
    </label>
  );
}

/** Select bound to a URL param (e.g. ?status=active). */
/** `fallback`: the value the page uses when the URL has none (so the select shows it). */
export function UrlSelect({ param, options, label, fallback }: { param: string; options: { value: string; label: string }[]; label: string; fallback?: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <select
      className="input w-auto"
      aria-label={label}
      value={sp.get(param) ?? fallback ?? ""}
      onChange={(e) => {
        const next = new URLSearchParams(sp.toString());
        if (e.target.value) next.set(param, e.target.value);
        else next.delete(param);
        router.replace(`${path}${next.size ? `?${next}` : ""}`);
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
