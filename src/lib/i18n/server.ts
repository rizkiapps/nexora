import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/current";
import { translator, type Locale } from "./index";

export const LOCALE_COOKIE = "nx_locale";

/** Locale for this request: the signed-in user's preference, else the cookie (login page), else Indonesian. */
export async function getLocale(): Promise<Locale> {
  const u = await getCurrentUser();
  if (u) return u.locale;
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  return c === "en" ? "en" : "id";
}

export async function getT() {
  const locale = await getLocale();
  return { locale, t: translator(locale) };
}
