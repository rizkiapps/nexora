import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Tx = Prisma.TransactionClient | typeof db;

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DEACTIVATE"
  | "ACTIVATE"
  | "TRANSFER"
  | "DELETE"
  | "VOID"
  | "APPROVE"
  | "LOGIN"
  | "LOGIN_FAILED"
  | "LOGOUT"
  | "SETTINGS"
  | "EXPORT";

/** JSON-safe copy (Decimal and Date become strings) so before/after can be stored. */
export function snapshot<T>(v: T): Prisma.InputJsonValue | undefined {
  if (v == null) return undefined;
  return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
}

/**
 * Append one audit row. Pass the transaction client when the change itself
 * runs in a transaction so both commit (or roll back) together.
 */
export async function audit(
  tx: Tx,
  e: { userId: string | null; action: AuditAction; entity: string; entityId?: string | null; before?: unknown; after?: unknown; ip?: string | null },
) {
  await tx.auditLog.create({
    data: {
      userId: e.userId,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId ?? null,
      before: snapshot(e.before),
      after: snapshot(e.after),
      ip: e.ip ?? null,
    },
  });
}
