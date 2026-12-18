import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";

export const SESSION_COOKIE = "nx_session";
const SESSION_DAYS = 7;
const RENEW_WHEN_DAYS_LEFT = 3;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s === "change-me" || s.length < 32) {
    throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  }
  return s;
}

/** The DB never stores the cookie token itself, only its HMAC. A DB leak cannot be replayed as cookies. */
export function sessionIdFromToken(token: string) {
  return createHmac("sha256", secret()).update(token).digest("hex");
}

async function clientInfo() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

/** Create a session and set the cookie. Only callable from Server Functions / Route Handlers. */
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  const { ip, userAgent } = await clientInfo();
  await db.session.create({ data: { id: sessionIdFromToken(token), userId, expiresAt, ip, userAgent } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Look up the session for the current request. Returns null if missing, expired or user inactive. */
export async function readSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = sessionIdFromToken(token);
  const session = await db.session.findUnique({
    where: { id },
    include: { user: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now() || !session.user.isActive) {
    await db.session.delete({ where: { id } }).catch(() => {});
    return null;
  }
  // Sliding expiry: extend in the DB when close to expiring. The cookie is
  // refreshed the next time a Server Function runs (cookies can't be set while rendering).
  if (session.expiresAt.getTime() - Date.now() < RENEW_WHEN_DAYS_LEFT * 864e5) {
    await db.session.update({ where: { id }, data: { expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) } });
  }
  return session;
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: sessionIdFromToken(token) } });
  store.delete(SESSION_COOKIE);
}

export async function requestIp() {
  return (await clientInfo()).ip;
}
