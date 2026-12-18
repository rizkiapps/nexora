"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { formObject, optDate, optStr, reqDate, reqStr, runAction, UserError, type ActionResult } from "@/lib/action";
import { checklistProgress } from "@/lib/ops-rules";
import { parsePrice } from "@/lib/money";

const TYPES = ["OPENING", "CLOSING", "CLEANING", "DISPLAY", "STOCKROOM", "CASHIER", "SOP", "AUDIT", "CUSTOM"] as const;

// ───────── Templates ─────────

/** Items: one per line; a line starting with "~" is optional. */
function parseItems(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((l, i) => ({ text: l.replace(/^~\s*/, "").slice(0, 300), required: !l.startsWith("~"), sortOrder: i + 1 }));
}

export async function saveTemplate(id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("operations", "approve");
      const d = z.object({ name: reqStr(120), type: z.enum(TYPES), items: reqStr(20000) }).parse(formObject(fd));
      const items = parseItems(d.items);
      if (items.length === 0) throw new UserError("common.required", "items");
      const ip = await requestIp();
      await db.$transaction(async (tx) => {
        const before = id ? await tx.checklistTemplate.findUniqueOrThrow({ where: { id }, include: { items: true } }) : null;
        if (id) await tx.checklistTemplateItem.deleteMany({ where: { templateId: id } });
        const after = id
          ? await tx.checklistTemplate.update({ where: { id }, data: { name: d.name, type: d.type, items: { create: items } }, include: { items: true } })
          : await tx.checklistTemplate.create({ data: { name: d.name, type: d.type, items: { create: items } }, include: { items: true } });
        await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "checklistTemplate", entityId: after.id, before, after, ip });
      });
      revalidatePath("/operations");
      return { ok: true };
    },
    { name: ["name", "ops.dupTemplate"] },
  );
}

export async function setTemplateActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("operations", "approve");
    const after = await db.checklistTemplate.update({ where: { id }, data: { isActive: active } });
    await audit(db, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "checklistTemplate", entityId: id, after, ip: await requestIp() });
    revalidatePath("/operations");
    return { ok: true };
  });
}

// ───────── Runs: assign → complete → submit → review ─────────

export async function assignChecklist(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("operations", "create");
      const d = z.object({ templateId: reqStr(40), storeId: reqStr(40), date: reqDate, assigneeId: optStr(40) }).parse(formObject(fd));
      await assertStoreAccess(d.storeId);
      const tpl = await db.checklistTemplate.findUniqueOrThrow({ where: { id: d.templateId }, include: { items: { orderBy: { sortOrder: "asc" } } } });
      if (!tpl.isActive) throw new UserError("common.error", "templateId");
      if (d.assigneeId) {
        const ok = await db.staffStoreAssignment.findFirst({
          where: { staffId: d.assigneeId, storeId: d.storeId, startDate: { lte: d.date }, OR: [{ endDate: null }, { endDate: { gte: d.date } }] },
        });
        if (!ok) throw new UserError("sales.salespersonNotInStore", "assigneeId");
      }
      const ip = await requestIp();
      const run = await db.$transaction(async (tx) => {
        const r = await tx.checklistRun.create({
          data: {
            templateId: tpl.id,
            storeId: d.storeId,
            date: d.date,
            assigneeId: d.assigneeId ?? null,
            createdById: u.id,
            items: { create: tpl.items.map((i) => ({ text: i.text, required: i.required, sortOrder: i.sortOrder })) },
          },
        });
        await audit(tx, { userId: u.id, action: "CREATE", entity: "checklist", entityId: r.id, after: { template: tpl.name, storeId: d.storeId, date: d.date }, ip });
        return r;
      });
      revalidatePath("/operations");
      return { ok: true, id: run.id };
    },
    { template_id: ["templateId", "ops.dupRun"] },
  );
}

const ProgressSchema = z.object({
  items: z.array(z.object({ id: z.string(), checked: z.boolean(), note: z.string().max(300).nullable() })).max(200),
  submit: z.boolean(),
});

export async function saveChecklist(runId: string, input: z.input<typeof ProgressSchema>): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("operations", "create");
    const d = ProgressSchema.parse(input);
    const run = await db.checklistRun.findUniqueOrThrow({ where: { id: runId }, include: { items: true } });
    await assertStoreAccess(run.storeId);
    if (run.status !== "ASSIGNED" && run.status !== "CORRECTION_REQUESTED") throw new UserError("ops.locked");
    const byId = new Map(d.items.map((i) => [i.id, i]));
    const merged = run.items.map((i) => ({ ...i, checked: byId.get(i.id)?.checked ?? i.checked, note: byId.get(i.id)?.note ?? i.note }));
    if (d.submit && !checklistProgress(merged).complete) throw new UserError("ops.requiredMissing");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      for (const i of merged) {
        const orig = run.items.find((x) => x.id === i.id)!;
        if (orig.checked !== i.checked || (orig.note ?? null) !== (i.note || null)) {
          await tx.checklistRunItem.update({ where: { id: i.id }, data: { checked: i.checked, note: i.note || null } });
        }
      }
      if (d.submit) {
        await tx.checklistRun.update({ where: { id: runId }, data: { status: "SUBMITTED", submittedById: u.id, submittedAt: new Date() } });
        await audit(tx, { userId: u.id, action: "UPDATE", entity: "checklist", entityId: runId, before: { status: run.status }, after: { status: "SUBMITTED", progress: checklistProgress(merged) }, ip });
      }
    });
    revalidatePath("/operations");
    revalidatePath(`/operations/runs/${runId}`);
    return { ok: true };
  });
}

export async function reviewChecklist(runId: string, decision: "APPROVE" | "CORRECTION", note: string): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("operations", "approve");
    const run = await db.checklistRun.findUniqueOrThrow({ where: { id: runId } });
    await assertStoreAccess(run.storeId);
    if (run.status !== "SUBMITTED") throw new UserError("ops.notSubmitted");
    const n = note.trim().slice(0, 1000);
    if (decision === "CORRECTION" && n.length < 5) throw new UserError("ops.needCorrectionNote", "note");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      await tx.checklistRun.update({
        where: { id: runId },
        data: { status: decision === "APPROVE" ? "APPROVED" : "CORRECTION_REQUESTED", reviewedById: u.id, reviewedAt: new Date(), reviewNote: n || null },
      });
      await audit(tx, { userId: u.id, action: decision === "APPROVE" ? "APPROVE" : "UPDATE", entity: "checklist", entityId: runId, before: { status: run.status }, after: { status: decision === "APPROVE" ? "APPROVED" : "CORRECTION_REQUESTED", note: n }, ip });
    });
    revalidatePath("/operations");
    revalidatePath(`/operations/runs/${runId}`);
    return { ok: true };
  });
}

// ───────── Maintenance & corrective actions ─────────

const WorkStatus = z.enum(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]);

export async function saveMaintenance(id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("operations", id ? "edit" : "create");
    const d = z
      .object({
        storeId: reqStr(40),
        date: reqDate,
        area: reqStr(80),
        description: reqStr(1000),
        vendor: optStr(120),
        cost: z.preprocess((v) => (v === "" || v == null ? undefined : parsePrice(String(v))), z.number({ error: "product.priceInvalid" }).min(0, "product.priceInvalid").optional()),
        status: WorkStatus,
        doneAt: optDate,
      })
      .parse(formObject(fd));
    await assertStoreAccess(d.storeId);
    const data = { ...d, vendor: d.vendor ?? null, cost: d.cost?.toFixed(2) ?? null, doneAt: d.status === "DONE" ? (d.doneAt ?? d.date) : null };
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = id ? await tx.maintenanceRecord.findUniqueOrThrow({ where: { id } }) : null;
      if (before) await assertStoreAccess(before.storeId);
      const after = id ? await tx.maintenanceRecord.update({ where: { id }, data }) : await tx.maintenanceRecord.create({ data: { ...data, createdById: u.id } });
      await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "maintenance", entityId: after.id, before, after, ip });
    });
    revalidatePath("/operations");
    return { ok: true };
  });
}

export async function saveCorrective(id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("operations", id ? "edit" : "create");
    const d = z
      .object({
        storeId: reqStr(40),
        source: z.enum(["CHECKLIST", "AUDIT", "MAINTENANCE", "OTHER"]),
        sourceId: optStr(40),
        description: reqStr(1000),
        owner: optStr(120),
        dueDate: optDate,
        status: WorkStatus,
        resolution: optStr(1000),
      })
      .parse(formObject(fd));
    await assertStoreAccess(d.storeId);
    if (d.status === "DONE" && !d.resolution) throw new UserError("ops.needResolution", "resolution");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = id ? await tx.correctiveAction.findUniqueOrThrow({ where: { id } }) : null;
      if (before) await assertStoreAccess(before.storeId);
      const data = { ...d, sourceId: d.sourceId ?? null, owner: d.owner ?? null, dueDate: d.dueDate ?? null, resolution: d.resolution ?? null, closedAt: d.status === "DONE" ? (before?.closedAt ?? new Date()) : null };
      const after = id ? await tx.correctiveAction.update({ where: { id }, data }) : await tx.correctiveAction.create({ data: { ...data, createdById: u.id } });
      await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "corrective", entityId: after.id, before, after, ip });
    });
    revalidatePath("/operations");
    return { ok: true };
  });
}
