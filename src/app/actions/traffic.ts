"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { getSettings } from "@/lib/settings";
import { dateFromIso, isoDate, todayInTz } from "@/lib/dates";

const Schema = z.object({
  storeId: z.string().min(1),
  // value: a count, or null to clear an entry back to "not entered"
  entries: z.array(z.object({ date: z.string().refine(isoDate), count: z.number().int().min(0).max(1_000_000).nullable() })).max(62),
});

/** Save a batch of daily traffic counts. Each change is audited. */
export async function saveTraffic(input: z.input<typeof Schema>): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("traffic", "create");
    const d = Schema.parse(input);
    await assertStoreAccess(d.storeId);
    const today = todayInTz((await getSettings())["business.timezone"]);
    for (const e of d.entries) if (e.date > today) throw new UserError("traffic.future", `d.${e.date}`);
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      for (const e of d.entries) {
        const date = dateFromIso(e.date);
        const before = await tx.dailyTraffic.findUnique({ where: { storeId_date: { storeId: d.storeId, date } } });
        if (e.count === null) {
          if (before) {
            await tx.dailyTraffic.delete({ where: { id: before.id } });
            await audit(tx, { userId: u.id, action: "DELETE", entity: "traffic", entityId: before.id, before, ip });
          }
          continue;
        }
        if (before?.count === e.count) continue;
        const after = await tx.dailyTraffic.upsert({
          where: { storeId_date: { storeId: d.storeId, date } },
          update: { count: e.count, enteredById: u.id },
          create: { storeId: d.storeId, date, count: e.count, enteredById: u.id },
        });
        await audit(tx, { userId: u.id, action: before ? "UPDATE" : "CREATE", entity: "traffic", entityId: after.id, before, after, ip });
      }
    });
    revalidatePath("/sales/traffic");
    return { ok: true };
  });
}
