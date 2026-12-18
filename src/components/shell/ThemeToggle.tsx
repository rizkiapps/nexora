"use client";

import { useTransition } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { setTheme } from "@/app/actions/preferences";

type Mode = "LIGHT" | "DARK" | "SYSTEM";
const NEXT: Record<Mode, Mode> = { LIGHT: "DARK", DARK: "SYSTEM", SYSTEM: "LIGHT" };

export function applyThemeAttr(mode: Mode) {
  document.documentElement.setAttribute("data-theme", mode.toLowerCase());
}

/** Cycles Light → Dark → System. Applies instantly, then saves to the account. */
export function ThemeToggle({ current, labels }: { current: Mode; labels: Record<Mode, string> }) {
  const [pending, start] = useTransition();
  const Icon = current === "LIGHT" ? Sun : current === "DARK" ? Moon : Monitor;
  const next = NEXT[current];
  return (
    <button
      type="button"
      className="btn btn-icon btn-ghost glass !rounded-full"
      disabled={pending}
      title={`${labels[current]} → ${labels[next]}`}
      aria-label={`${labels[current]} → ${labels[next]}`}
      onClick={() => {
        applyThemeAttr(next);
        start(async () => {
          await setTheme(next);
        });
      }}
    >
      <Icon size={17} />
    </button>
  );
}
