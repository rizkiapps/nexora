"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { runAction, type ActionResult } from "@/lib/action";
import { getSettings } from "@/lib/settings";

const TZ = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "common.error");

const BusinessSchema = z.object({
  "business.timezone": TZ,
  "business.weekStart": z.coerce.number().int().refine((n) => [0, 1, 6].includes(n)),
  "business.fiscalYearStartMonth": z.coerce.number().int().min(1).max(12),
  "business.currency": z.enum(["IDR", "USD", "SGD", "MYR"]),
  "lfl.minMonthsOpen": z.coerce.number().int().min(0).max(60),
  "kpi.targetProration": z.enum(["DAILY", "NONE"]),
  "kpi.eptDefinition": z.enum(["NET_SALES_PER_TRAFFIC", "GROSS_SALES_PER_TRAFFIC"]),
  "kpi.aurDefinition": z.enum(["NET_SALES_PER_UNIT", "GROSS_SALES_PER_UNIT"]),
  "notify.scrMinPct": z.coerce.number().min(0).max(100),
  "notify.declinePct": z.coerce.number().min(0).max(100),
  "notify.paceWarnPct": z.coerce.number().min(0).max(200),
  "notify.trafficMissingDays": z.coerce.number().int().min(0).max(31),
  "notify.attendanceIssues": z.coerce.number().int().min(0).max(31),
  "attendance.defaultStart": z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "attendance.timeFormat"),
  "attendance.graceMinutes": z.coerce.number().int().min(0).max(120),
  "attendance.breakAllowedMinutes": z.coerce.number().int().min(0).max(600),
  // Checkbox: present = "on", absent = off.
  "inventory.deductOnSale": z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  "inventory.slowCoverDays": z.coerce.number().int().min(1).max(3650),
  "inventory.fastCoverDays": z.coerce.number().int().min(1).max(365),
  "inventory.salesWindowDays": z.coerce.number().int().min(7).max(365),
});

export async function updateBusinessSettings(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("settings", "edit");
    const d = BusinessSchema.parse(Object.fromEntries(fd));
    const before = await getSettings();
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      for (const [key, value] of Object.entries(d)) {
        await tx.appSetting.upsert({ where: { key }, update: { value, updatedBy: u.id }, create: { key, value, updatedBy: u.id } });
      }
      const changedBefore: Record<string, unknown> = {};
      const changedAfter: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(d)) {
        if ((before as Record<string, unknown>)[k] !== v) {
          changedBefore[k] = (before as Record<string, unknown>)[k];
          changedAfter[k] = v;
        }
      }
      if (Object.keys(changedAfter).length) {
        await audit(tx, { userId: u.id, action: "SETTINGS", entity: "settings", entityId: "business", before: changedBefore, after: changedAfter, ip });
      }
    });
    revalidatePath("/settings");
    return { ok: true };
  });
}
