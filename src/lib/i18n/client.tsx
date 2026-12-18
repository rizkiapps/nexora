"use client";

import { createContext, useContext, useMemo } from "react";
import { translator, type Locale, type T } from "./index";

const Ctx = createContext<{ locale: Locale; t: T }>({ locale: "id", t: translator("id") });

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: translator(locale) }), [locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useT() {
  return useContext(Ctx);
}

/** Translate an action error that may be a dictionary key or plain text. */
export function useErr() {
  const { t } = useT();
  return (k?: string) => (k ? t(k as Parameters<T>[0]) : undefined);
}
