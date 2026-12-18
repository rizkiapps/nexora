"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { assertStaffAccess } from "@/lib/staff-access";
import { formObject, optDate, optStr, reqDate, reqStr, runAction, UserError, type ActionResult } from "@/lib/action";
import { getSettings } from "@/lib/settings";
import { dateFromIso, isoDate, todayInTz } from "@/lib/dates";
import { canMove, needsApproval, resolveAttendance, isHHMM, type Stage } from "@/lib/ops-rules";
import { saveAttachment } from "@/lib/attachments";

// ───────── Attendance ─────────

const hhmm = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().refine(isHHMM, "attendance.timeFormat").nullable());

const RowSchema = z.object({
  staffId: z.string().min(1),
  status: z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE", "SICK", "OFF"]).nullable(),
  scheduledStart: hhmm,
  checkIn: hhmm,
  checkOut: hhmm,
  breakMinutes: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).max(600).nullable()),
  leaveType: z.string().max(40).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
});

/** Save a day's attendance for a store. A row with status null removes the entry (back to "not recorded"). */
export async function saveAttendance(input: { storeId: string; date: string; rows: z.input<typeof RowSchema>[] }): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("discipline", "create");
    const storeId = z.string().min(1).parse(input.storeId);
    if (!isoDate(input.date)) throw new UserError("common.error");
    await assertStoreAccess(storeId);
    const s = await getSettings();
    if (input.date > todayInTz(s["business.timezone"])) throw new UserError("traffic.future");
    const date = dateFromIso(input.date);
    const rows = z.array(RowSchema).max(200).parse(input.rows);
    const grace = Number(s["attendance.graceMinutes"]);
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      for (const r of rows) {
        // Only staff assigned to this store on that date.
        const assigned = await tx.staffStoreAssignment.findFirst({
          where: { staffId: r.staffId, storeId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }] },
        });
        if (!assigned) throw new UserError("sales.salespersonNotInStore");
        const before = await tx.attendanceRecord.findUnique({ where: { staffId_date: { staffId: r.staffId, date } } });
        if (r.status === null) {
          if (before) {
            await tx.attendanceRecord.delete({ where: { id: before.id } });
            await audit(tx, { userId: u.id, action: "DELETE", entity: "attendance", entityId: before.id, before, ip });
          }
          continue;
        }
        const resolved = resolveAttendance({ status: r.status, scheduledStart: r.scheduledStart, checkIn: r.checkIn }, grace);
        const working = resolved.status === "PRESENT" || resolved.status === "LATE";
        const data = {
          status: resolved.status,
          lateMinutes: resolved.lateMinutes,
          scheduledStart: working ? r.scheduledStart : null,
          checkIn: working ? r.checkIn : null,
          checkOut: working ? r.checkOut : null,
          breakMinutes: working ? r.breakMinutes : null,
          leaveType: resolved.status === "LEAVE" ? (r.leaveType ?? null) : null,
          note: r.note ?? null,
          recordedById: u.id,
        };
        const FIELDS = ["status", "lateMinutes", "scheduledStart", "checkIn", "checkOut", "breakMinutes", "leaveType", "note"] as const;
        if (before && FIELDS.every((k) => (before[k] ?? null) === (data[k] ?? null))) continue; // unchanged
        if (before && !(await hasPerm("discipline", "edit"))) throw new UserError("common.forbidden");
        const after = await tx.attendanceRecord.upsert({
          where: { staffId_date: { staffId: r.staffId, date } },
          update: data,
          create: { ...data, staffId: r.staffId, storeId, date },
        });
        await audit(tx, { userId: u.id, action: before ? "UPDATE" : "CREATE", entity: "attendance", entityId: after.id, before, after, ip });
      }
    });
    revalidatePath("/discipline");
    return { ok: true };
  });
}

async function hasPerm(resource: "discipline", action: "edit") {
  try {
    await assertPermission(resource, action);
    return true;
  } catch {
    return false;
  }
}

// ───────── Discipline records ─────────

const CATEGORIES = ["LATE", "ABSENCE", "BREAK_OVERRUN", "SOP_VIOLATION", "CONDUCT", "OTHER"] as const;

export async function createDisciplineRecord(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("discipline", "create");
    const d = z
      .object({
        staffId: reqStr(40),
        date: reqDate,
        category: z.enum(CATEGORIES),
        stage: z.enum(["OBSERVATION", "REPORTED"]),
        description: reqStr(2000),
      })
      .parse(formObject(fd));
    await assertStaffAccess(d.staffId);
    // The record belongs to the store the person worked at on that date.
    const a = await db.staffStoreAssignment.findFirst({
      where: { staffId: d.staffId, startDate: { lte: d.date }, OR: [{ endDate: null }, { endDate: { gte: d.date } }] },
    });
    if (!a) throw new UserError("discipline.noStoreOnDate", "date");
    await assertStoreAccess(a.storeId);
    const file = fd.get("evidence");
    const ip = await requestIp();
    const rec = await db.$transaction(async (tx) => {
      const r = await tx.disciplineRecord.create({ data: { ...d, storeId: a.storeId, recordedById: u.id } });
      if (file instanceof File && file.size > 0) await saveAttachment(tx, { entity: "discipline", entityId: r.id, file, userId: u.id });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "discipline", entityId: r.id, after: r, ip });
      return r;
    });
    revalidatePath("/discipline");
    return { ok: true, id: rec.id };
  });
}

const FORMAL = ["VERBAL_WARNING", "WRITTEN_WARNING", "SP1", "SP2", "SP3", "SUSPENSION"] as const;

/** Move a record to its next stage. Verify / formal action / dismiss need discipline:approve. */
export async function moveDiscipline(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const d = z
      .object({
        to: z.enum(["REPORTED", "VERIFIED", "FORMAL_ACTION", "DISMISSED"]),
        formalAction: z.preprocess((v) => (v === "" ? undefined : v), z.enum(FORMAL).optional()),
        followUpAction: optStr(1000),
        followUpDue: optDate,
        evaluation: optStr(1000),
      })
      .parse(formObject(fd));
    const u = await assertPermission("discipline", needsApproval(d.to) ? "approve" : "edit");
    const before = await db.disciplineRecord.findUniqueOrThrow({ where: { id } });
    await assertStoreAccess(before.storeId);
    if (!canMove(before.stage as Stage, d.to)) throw new UserError("discipline.badTransition");
    if (d.to === "FORMAL_ACTION" && !d.formalAction) throw new UserError("common.required", "formalAction");
    if ((d.to === "DISMISSED" || d.to === "VERIFIED") && !d.evaluation) throw new UserError("discipline.needReason", "evaluation");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const after = await tx.disciplineRecord.update({
        where: { id },
        data: {
          stage: d.to,
          ...(d.to === "VERIFIED" ? { verifiedById: u.id, verifiedAt: new Date() } : {}),
          ...(d.to === "FORMAL_ACTION" ? { formalAction: d.formalAction } : {}),
          ...(d.to === "DISMISSED" && before.verifiedAt ? { verifiedAt: null, verifiedById: null } : {}),
          followUpAction: d.followUpAction ?? before.followUpAction,
          followUpDue: d.followUpDue ?? before.followUpDue,
          evaluation: d.evaluation ?? before.evaluation,
        },
      });
      await audit(tx, { userId: u.id, action: needsApproval(d.to) ? "APPROVE" : "UPDATE", entity: "discipline", entityId: id, before: { stage: before.stage }, after: { stage: after.stage, formalAction: after.formalAction, evaluation: after.evaluation }, ip });
    });
    revalidatePath("/discipline");
    revalidatePath(`/discipline/${id}`);
    return { ok: true };
  });
}

/** Add another evidence file to an existing record. */
export async function addDisciplineEvidence(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("discipline", "edit");
    const rec = await db.disciplineRecord.findUniqueOrThrow({ where: { id } });
    await assertStoreAccess(rec.storeId);
    const file = fd.get("evidence");
    if (!(file instanceof File) || file.size === 0) throw new UserError("common.required", "evidence");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const att = await saveAttachment(tx, { entity: "discipline", entityId: id, file, userId: u.id });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "attachment", entityId: att.id, after: { entity: "discipline", entityId: id, filename: att.filename, size: att.size }, ip });
    });
    revalidatePath(`/discipline/${id}`);
    return { ok: true };
  });
}
