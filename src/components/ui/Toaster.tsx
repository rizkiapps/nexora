"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, TriangleAlert } from "lucide-react";

type Toast = { id: number; text: string; kind: "ok" | "error" };
const listeners = new Set<(t: Toast) => void>();
let seq = 0;

/** Show a short confirmation. Works from any client component. */
export function toast(text: string, kind: "ok" | "error" = "ok") {
  const t = { id: ++seq, text, kind };
  listeners.forEach((l) => l(t));
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const add = (t: Toast) => {
      setItems((xs) => [...xs, t]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 3200);
    };
    listeners.add(add);
    return () => {
      listeners.delete(add);
    };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-5 right-5 z-[100] flex flex-col gap-2">
      {items.map((t) => (
        <div key={t.id} className="panel flex items-center gap-2 px-4 py-3 text-[13px] font-medium">
          {t.kind === "ok" ? <CheckCircle2 size={16} className="text-pos" /> : <TriangleAlert size={16} className="text-neg" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}
