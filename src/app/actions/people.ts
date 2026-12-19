"use server";

import { revalidatePath } from "next/cache";
import { saveAttachment } from "@/lib/attachments";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { assertStaffAccess } from "@/lib/staff-access";
import { formObject, optDate, optStr, reqDate, reqStr, runAction, UserError, type ActionResult } from "@/lib/action";
import { averageScore } from "@/lib/ops-rules";
import { storeOnDate } from "@/lib/staff-rules";

const done = (staffId?: string) => {
  revalidatePath("/people");
  if (staffId) revalidatePath(`/people/${staffId}`);
};

// ───────── Criteria (configurable) ─────────

const CriterionSchema = z.object({
  area: reqStr(40).transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]+/g, "_")),
  name: reqStr(120),
  description: optStr(300),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export async function saveCriterion(id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(
    async () => {
      const u = await assertPermission("people_development", "approve");
      const d = CriterionSchema.parse(formObject(fd));
      const ip = await requestIp();
      await db.$transaction(async (tx) => {
        const before = id ? await tx.assessmentCriterion.findUniqueOrThrow({ where: { id } }) : null;
        const after = id ? await tx.assessmentCriterion.update({ where: { id }, data: d }) : await tx.assessmentCriterion.create({ data: d });
        await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "criterion", entityId: after.id, before, after, ip });
      });
      revalidatePath("/people/criteria");
      return { ok: true };
    },
    { area: ["name", "people.dupCriterion"] },
  );
}

export async function setCriterionActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", "approve");
    const after = await db.assessmentCriterion.update({ where: { id }, data: { isActive: active } });
    await audit(db, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "criterion", entityId: id, after, ip: await requestIp() });
    revalidatePath("/people/criteria");
    return { ok: true };
  });
}

// ───────── Assessments & appraisals ─────────

export async function createAssessment(staffId: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", "create");
    await assertStaffAccess(staffId);
    const o = formObject(fd);
    const d = z
      .object({
        date: reqDate,
        type: z.enum(["COMPETENCY", "APPRAISAL"]),
        rating: optStr(30),
        strengths: optStr(1000),
        gaps: optStr(1000),
        notes: optStr(1000),
      })
      .parse(o);
    const criteria = await db.assessmentCriterion.findMany({ where: { isActive: true } });
    const scores = criteria
      .map((c) => ({ criterionId: c.id, score: Number(o[`score_${c.id}`]), comment: typeof o[`comment_${c.id}`] === "string" ? (o[`comment_${c.id}`] as string).trim().slice(0, 300) || null : null }))
      .filter((s) => Number.isInteger(s.score) && s.score >= 1 && s.score <= 5);
    if (scores.length === 0) throw new UserError("people.needScores");
    const assignments = await db.staffStoreAssignment.findMany({ where: { staffId } });
    const storeId = storeOnDate(assignments, d.date);
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const a = await tx.assessment.create({
        data: {
          staffId,
          storeId,
          date: d.date,
          type: d.type,
          assessorId: u.id,
          average: averageScore(scores.map((s) => s.score))?.toFixed(2),
          rating: d.type === "APPRAISAL" ? (d.rating ?? null) : null,
          strengths: d.strengths,
          gaps: d.gaps,
          notes: d.notes,
          scores: { create: scores },
        },
        include: { scores: true },
      });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "assessment", entityId: a.id, after: a, ip });
    });
    done(staffId);
    return { ok: true };
  });
}

// ───────── IDP goals ─────────

const GoalSchema = z.object({
  title: reqStr(160),
  area: optStr(40),
  action: optStr(1000),
  targetDate: optDate,
  status: z.enum(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]).default("OPEN"),
  evaluation: optStr(1000),
});

export async function saveGoal(staffId: string, id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", id ? "edit" : "create");
    await assertStaffAccess(staffId);
    const d = GoalSchema.parse(formObject(fd));
    if (d.status === "DONE" && !d.evaluation) throw new UserError("people.needEvaluation", "evaluation");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = id ? await tx.developmentGoal.findFirstOrThrow({ where: { id, staffId } }) : null;
      const data = { ...d, area: d.area ?? null, action: d.action ?? null, targetDate: d.targetDate ?? null, evaluation: d.evaluation ?? null };
      const after = id ? await tx.developmentGoal.update({ where: { id }, data }) : await tx.developmentGoal.create({ data: { ...data, staffId, createdById: u.id } });
      await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "goal", entityId: after.id, before, after, ip });
    });
    done(staffId);
    return { ok: true };
  });
}

// ───────── Training ─────────

const TrainingSchema = z.object({
  title: reqStr(160),
  provider: optStr(120),
  date: reqDate,
  hours: z.preprocess((v) => (v === "" || v == null ? undefined : Number(String(v).replace(",", "."))), z.number().min(0).max(1000).optional()),
  status: z.enum(["ASSIGNED", "COMPLETED", "CANCELLED"]).default("ASSIGNED"),
  result: optStr(500),
});

export async function saveTraining(staffId: string, id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", id ? "edit" : "create");
    await assertStaffAccess(staffId);
    const d = TrainingSchema.parse(formObject(fd));
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = id ? await tx.trainingRecord.findFirstOrThrow({ where: { id, staffId } }) : null;
      const data = { title: d.title, provider: d.provider ?? null, date: d.date, hours: d.hours?.toFixed(2) ?? null, status: d.status, result: d.result ?? null };
      const after = id ? await tx.trainingRecord.update({ where: { id }, data }) : await tx.trainingRecord.create({ data: { ...data, staffId, createdById: u.id } });
      await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "training", entityId: after.id, before, after, ip });
    });
    done(staffId);
    return { ok: true };
  });
}

// ───────── Coaching ─────────

export async function createCoaching(staffId: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", "create");
    await assertStaffAccess(staffId);
    const d = z.object({ date: reqDate, topic: reqStr(160), notes: optStr(2000), followUp: optStr(500), followUpDate: optDate }).parse(formObject(fd));
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const c = await tx.coachingRecord.create({ data: { ...d, staffId, coachId: u.id } });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "coaching", entityId: c.id, after: c, ip });
    });
    done(staffId);
    return { ok: true };
  });
}

// ───────── Career ─────────

export async function createCareerEvent(staffId: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", "approve");
    await assertStaffAccess(staffId);
    const d = z
      .object({ date: reqDate, type: z.enum(["PROMOTION", "ROLE_CHANGE", "RECOGNITION", "CERTIFICATION"]), fromValue: optStr(120), toValue: optStr(120), notes: optStr(1000) })
      .parse(formObject(fd));
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const e = await tx.careerEvent.create({ data: { ...d, staffId, createdById: u.id } });
      // A promotion or role change also updates the staff position (audited separately).
      if ((d.type === "PROMOTION" || d.type === "ROLE_CHANGE") && d.toValue) {
        const before = await tx.staff.findUniqueOrThrow({ where: { id: staffId } });
        const after = await tx.staff.update({ where: { id: staffId }, data: { position: d.toValue } });
        await audit(tx, { userId: u.id, action: "UPDATE", entity: "staff", entityId: staffId, before: { position: before.position }, after: { position: after.position }, ip });
      }
      await audit(tx, { userId: u.id, action: "CREATE", entity: "career", entityId: e.id, after: e, ip });
    });
    done(staffId);
    revalidatePath(`/staff/${staffId}`);
    return { ok: true };
  });
}

// ───────── Documentation photos ─────────

/**
 * Add a documentation photo/PDF to a staff member's development record, optionally
 * linked to one training or coaching session ("training:<id>", "coaching:<id>").
 */
export async function addPeoplePhoto(staffId: string, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", "create");
    await assertStaffAccess(staffId);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("common.required");
    const link = String(fd.get("link") ?? "");
    let entity = "people";
    let entityId = staffId;
    const [kind, id] = link.split(":");
    if (kind === "training" && id) {
      if (!(await db.trainingRecord.count({ where: { id, staffId } }))) throw new UserError("common.forbidden");
      entity = "training";
      entityId = id;
    } else if (kind === "coaching" && id) {
      if (!(await db.coachingRecord.count({ where: { id, staffId } }))) throw new UserError("common.forbidden");
      entity = "coaching";
      entityId = id;
    }
    const ip = await requestIp();
    const att = await db.$transaction(async (tx) => {
      const att = await saveAttachment(tx, { entity, entityId, file, userId: u.id });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "attachment", entityId: att.id, after: { entity, entityId, staffId, filename: att.filename, size: att.size }, ip });
      return att;
    });
    revalidatePath(`/people/${staffId}`);
    return { ok: true, id: att.id };
  });
}

/** Remove a documentation file (people_development:edit). The audit row keeps who and what. */
export async function deletePeoplePhoto(staffId: string, attachmentId: string): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("people_development", "edit");
    await assertStaffAccess(staffId);
    const att = await db.attachment.findUnique({ where: { id: attachmentId }, select: { id: true, entity: true, entityId: true, filename: true, size: true } });
    if (!att || !["people", "training", "coaching"].includes(att.entity)) throw new UserError("common.forbidden");
    const owner =
      att.entity === "people"
        ? att.entityId
        : att.entity === "training"
          ? (await db.trainingRecord.findUnique({ where: { id: att.entityId }, select: { staffId: true } }))?.staffId
          : (await db.coachingRecord.findUnique({ where: { id: att.entityId }, select: { staffId: true } }))?.staffId;
    if (owner !== staffId) throw new UserError("common.forbidden");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      await tx.attachment.delete({ where: { id: attachmentId } });
      await audit(tx, { userId: u.id, action: "DELETE", entity: "attachment", entityId: attachmentId, before: att, ip });
    });
    revalidatePath(`/people/${staffId}`);
    return { ok: true };
  });
}
