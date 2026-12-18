"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/current";
import { LOCALE_COOKIE } from "@/lib/i18n/server";

const MAX_FAILS = 5;
const WINDOW_MIN = 15;

// Verified against when the email is unknown, so response time doesn't reveal which emails exist.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString("hex")));

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
  next: z.string().optional(),
});

export type LoginState = { error?: "invalid" | "locked"; minutes?: number; email?: string } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });
  if (!parsed.success) return { error: "invalid", email: String(formData.get("email") ?? "") };
  const { email, password, next } = parsed.data;
  const ip = await requestIp();

  const since = new Date(Date.now() - WINDOW_MIN * 60_000);
  const fails = await db.auditLog.findMany({
    where: { action: "LOGIN_FAILED", entity: "auth", entityId: email, createdAt: { gte: since } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  if (fails.length >= MAX_FAILS) {
    const unlockAt = fails[fails.length - MAX_FAILS].createdAt.getTime() + WINDOW_MIN * 60_000;
    return { error: "locked", minutes: Math.max(1, Math.ceil((unlockAt - Date.now()) / 60_000)), email };
  }

  const user = await db.user.findUnique({ where: { email } });
  const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);
  if (!user || !ok || !user.isActive) {
    await audit(db, { userId: user?.id ?? null, action: "LOGIN_FAILED", entity: "auth", entityId: email, ip });
    return { error: "invalid", email };
  }

  await createSession(user.id);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(db, { userId: user.id, action: "LOGIN", entity: "auth", entityId: email, ip });
  const jar = await cookies();
  jar.set(LOCALE_COOKIE, user.locale, { path: "/", maxAge: 365 * 864e2, sameSite: "lax" });
  jar.set("nx_theme", user.theme.toLowerCase(), { path: "/", maxAge: 365 * 864e2, sameSite: "lax" });

  // Only allow same-site relative redirects.
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  redirect(target);
}

export async function logout() {
  const u = await getCurrentUser();
  if (u) await audit(db, { userId: u.id, action: "LOGOUT", entity: "auth", entityId: u.email, ip: await requestIp() });
  await destroySession();
  redirect("/login");
}

export async function setLoginLocale(locale: "id" | "en") {
  (await cookies()).set(LOCALE_COOKIE, locale === "en" ? "en" : "id", { path: "/", maxAge: 365 * 864e2, sameSite: "lax" });
}
