import "server-only";
import * as z from "zod";
import { Prisma } from "@/generated/prisma/client";
import { ForbiddenError } from "@/lib/auth/current";

export type ActionResult =
  | { ok: true; id?: string }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> };

/** Error with a translation key, thrown inside actions for business-rule failures. */
export class UserError extends Error {
  constructor(public key: string, public field?: string) {
    super(key);
  }
}

/**
 * Wraps a Server Function body: converts permission errors, validation errors,
 * unique-constraint violations and UserErrors into an ActionResult the form can show.
 * `uniqueField` maps a DB unique target (column name) to [form field, translation key].
 */
export async function runAction(
  fn: () => Promise<ActionResult>,
  uniqueField: Record<string, [string, string]> = {},
): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: "common.forbidden" };
    if (e instanceof UserError) return e.field ? { ok: false, fieldErrors: { [e.field]: e.key } } : { ok: false, error: e.key };
    if (e instanceof z.ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of e.issues) {
        const k = issue.path.length ? issue.path.map(String).join(".") : "_";
        fieldErrors[k] ??= issue.message;
      }
      return { ok: false, fieldErrors };
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const target = JSON.stringify(e.meta ?? {});
      for (const [col, [field, key]] of Object.entries(uniqueField)) {
        if (target.includes(col)) return { ok: false, fieldErrors: { [field]: key } };
      }
      return { ok: false, error: "common.error" };
    }
    console.error(e);
    return { ok: false, error: "common.error" };
  }
}

// ── Form parsing helpers (FormData → typed values) ──

/** Trimmed string; "" → undefined. */
export const optStr = (max = 200) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().max(max).optional());

export const reqStr = (max = 200) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(1, "common.required").max(max));

/** "YYYY-MM-DD" → Date at UTC midnight (matches @db.Date). "" → undefined. */
export const optDate = z.preprocess(
  (v) => (typeof v === "string" && v !== "" ? v : undefined),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .transform((s) => new Date(`${s}T00:00:00Z`))
    .optional(),
);

export const reqDate = z.preprocess(
  (v) => (typeof v === "string" ? v : ""),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "common.required")
    .transform((s) => new Date(`${s}T00:00:00Z`)),
);

export function formObject(fd: FormData) {
  const o: Record<string, FormDataEntryValue | FormDataEntryValue[]> = {};
  for (const key of new Set(fd.keys())) {
    const all = fd.getAll(key);
    o[key] = all.length > 1 ? all : all[0];
  }
  return o;
}

export function todayUTC() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function toDateInput(d: Date | null | undefined) {
  return d ? d.toISOString().slice(0, 10) : "";
}
