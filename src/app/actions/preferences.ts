"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current";
import { LOCALE_COOKIE } from "@/lib/i18n/server";
import { WALLPAPER_PRESETS, MAX_WALLPAPER_BYTES } from "@/lib/wallpapers";

export type PrefResult = { ok: true } | { ok: false; error: string };

const YEAR = 365 * 864e2;

async function me() {
  const u = await getCurrentUser();
  if (!u) throw new Error("Not signed in");
  return u;
}

export async function setTheme(theme: "LIGHT" | "DARK" | "SYSTEM"): Promise<PrefResult> {
  const u = await me();
  const t = z.enum(["LIGHT", "DARK", "SYSTEM"]).parse(theme);
  await db.user.update({ where: { id: u.id }, data: { theme: t } });
  (await cookies()).set("nx_theme", t.toLowerCase(), { path: "/", maxAge: YEAR, sameSite: "lax" });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setLocale(locale: "id" | "en"): Promise<PrefResult> {
  const u = await me();
  const l = z.enum(["id", "en"]).parse(locale);
  await db.user.update({ where: { id: u.id }, data: { locale: l } });
  (await cookies()).set(LOCALE_COOKIE, l, { path: "/", maxAge: YEAR, sameSite: "lax" });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setWallpaperPreset(key: string): Promise<PrefResult> {
  const u = await me();
  if (!WALLPAPER_PRESETS.includes(key as (typeof WALLPAPER_PRESETS)[number]) && key !== "custom") {
    return { ok: false, error: "invalid" };
  }
  if (key === "custom") {
    const row = await db.user.findUnique({ where: { id: u.id }, select: { wallpaperData: true } });
    if (!row?.wallpaperData) return { ok: false, error: "invalid" };
  }
  await db.user.update({ where: { id: u.id }, data: { wallpaper: key } });
  revalidatePath("/", "layout");
  return { ok: true };
}

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** The browser resizes the image first; the server re-checks type and size. */
export async function uploadWallpaper(dataUrl: string): Promise<PrefResult> {
  const u = await me();
  if (typeof dataUrl !== "string" || !DATA_URL.test(dataUrl)) return { ok: false, error: "invalid" };
  const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75);
  if (bytes > MAX_WALLPAPER_BYTES) return { ok: false, error: "tooBig" };
  await db.user.update({ where: { id: u.id }, data: { wallpaper: "custom", wallpaperData: dataUrl } });
  revalidatePath("/", "layout");
  return { ok: true };
}
