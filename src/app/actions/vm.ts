"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, assertStoreAccess } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { formObject, optDate, optStr, reqStr, runAction, UserError, type ActionResult } from "@/lib/action";
import { saveAttachment } from "@/lib/attachments";

// Visual Merchandising.
//  - Head office publishes display guidelines (visual_merchandising:approve): text + photos/PDFs.
//  - Stores send photos of their display (visual_merchandising:create).
//  - Head office reviews each submission: approved, or revision with a note.

const GuideSchema = z.object({ title: reqStr(160), description: optStr(4000), dueDate: optDate });

export async function saveGuide(id: string | null, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("visual_merchandising", "approve");
    const d = GuideSchema.parse(formObject(fd));
    const ip = await requestIp();
    const g = await db.$transaction(async (tx) => {
      const before = id ? await tx.vmGuide.findUniqueOrThrow({ where: { id } }) : null;
      const after = id
        ? await tx.vmGuide.update({ where: { id }, data: { title: d.title, description: d.description ?? null, dueDate: d.dueDate ?? null } })
        : await tx.vmGuide.create({ data: { title: d.title, description: d.description ?? null, dueDate: d.dueDate ?? null, createdById: u.id } });
      await audit(tx, { userId: u.id, action: id ? "UPDATE" : "CREATE", entity: "vm_guide", entityId: after.id, before, after, ip });
      return after;
    });
    revalidatePath("/visual-merchandising");
    revalidatePath("/notifications");
    return { ok: true, id: g.id };
  });
}

export async function setGuideActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("visual_merchandising", "approve");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.vmGuide.findUniqueOrThrow({ where: { id } });
      const after = await tx.vmGuide.update({ where: { id }, data: { isActive: active } });
      await audit(tx, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "vm_guide", entityId: id, before, after, ip });
    });
    revalidatePath("/visual-merchandising");
    revalidatePath("/notifications");
    return { ok: true, id };
  });
}

/** Add a mockup photo or a PDF to a guideline. */
export async function addGuideFile(guideId: string, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("visual_merchandising", "approve");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("common.required");
    if (!(await db.vmGuide.count({ where: { id: guideId } }))) throw new UserError("common.error");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const att = await saveAttachment(tx, { entity: "vm_guide", entityId: guideId, file, userId: u.id });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "attachment", entityId: att.id, after: { entity: "vm_guide", entityId: guideId, filename: att.filename, size: att.size }, ip });
      await tx.vmGuide.update({ where: { id: guideId }, data: { updatedAt: new Date() } });
    });
    revalidatePath(`/visual-merchandising/${guideId}`);
    revalidatePath("/visual-merchandising");
    return { ok: true };
  });
}

/**
 * A store sends a photo of its display. Photos go to the store's open submission for
 * the guideline (created on the first photo; a submission sent back for revision is
 * reopened), so a store never has two open submissions for one guideline.
 */
export async function submitDisplayPhoto(guideId: string, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("visual_merchandising", "create");
    const storeId = String(fd.get("storeId") ?? "");
    if (!storeId) throw new UserError("common.required", "storeId");
    await assertStoreAccess(storeId);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("common.required");
    const guide = await db.vmGuide.findUnique({ where: { id: guideId }, select: { isActive: true } });
    if (!guide?.isActive) throw new UserError("vm.closed");
    const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
    const ip = await requestIp();
    const sub = await db.$transaction(async (tx) => {
      let s = await tx.vmSubmission.findFirst({ where: { guideId, storeId, status: { in: ["SUBMITTED", "REVISION"] } }, orderBy: { createdAt: "desc" } });
      if (!s) {
        s = await tx.vmSubmission.create({ data: { guideId, storeId, note, submittedById: u.id } });
        await audit(tx, { userId: u.id, action: "CREATE", entity: "vm_submission", entityId: s.id, after: s, ip });
      } else if (s.status === "REVISION" || (note && note !== s.note)) {
        const before = s;
        s = await tx.vmSubmission.update({ where: { id: s.id }, data: { status: "SUBMITTED", note: note ?? s.note, submittedById: u.id } });
        await audit(tx, { userId: u.id, action: "UPDATE", entity: "vm_submission", entityId: s.id, before, after: s, ip });
      }
      const att = await saveAttachment(tx, { entity: "vm_submission", entityId: s.id, file, userId: u.id });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "attachment", entityId: att.id, after: { entity: "vm_submission", entityId: s.id, filename: att.filename, size: att.size }, ip });
      return s;
    });
    revalidatePath(`/visual-merchandising/${guideId}`);
    revalidatePath("/visual-merchandising");
    revalidatePath("/notifications");
    return { ok: true, id: sub.id };
  });
}

const ReviewSchema = z.object({ decision: z.enum(["APPROVED", "REVISION"]), reviewNote: optStr(1000) });

export async function reviewSubmission(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("visual_merchandising", "approve");
    const d = ReviewSchema.parse(formObject(fd));
    if (d.decision === "REVISION" && !d.reviewNote) throw new UserError("vm.needNote", "reviewNote");
    const ip = await requestIp();
    const s = await db.$transaction(async (tx) => {
      const before = await tx.vmSubmission.findUniqueOrThrow({ where: { id } });
      await assertStoreAccess(before.storeId);
      if (before.status !== "SUBMITTED") throw new UserError("vm.notPending");
      const after = await tx.vmSubmission.update({ where: { id }, data: { status: d.decision, reviewNote: d.reviewNote ?? null, reviewedById: u.id, reviewedAt: new Date() } });
      await audit(tx, { userId: u.id, action: "APPROVE", entity: "vm_submission", entityId: id, before, after, ip });
      return after;
    });
    revalidatePath(`/visual-merchandising/${s.guideId}`);
    revalidatePath("/visual-merchandising");
    revalidatePath("/notifications");
    return { ok: true, id };
  });
}
