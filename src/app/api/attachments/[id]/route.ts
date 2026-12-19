import { db } from "@/lib/db";
import { can, getAccessibleStoreIds, getCurrentUser } from "@/lib/auth/current";

/** Download an evidence file. Requires view permission on the owning module and access to its store. */
export async function GET(req: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  const u = await getCurrentUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await ctx.params;
  const att = await db.attachment.findUnique({ where: { id } });
  if (!att) return new Response(null, { status: 404 });

  let storeId: string | null = null;
  if (att.entity === "discipline") {
    if (!can(u, "discipline", "view")) return new Response(null, { status: 403 });
    storeId = (await db.disciplineRecord.findUnique({ where: { id: att.entityId }, select: { storeId: true } }))?.storeId ?? null;
  } else if (att.entity === "checklist") {
    if (!can(u, "operations", "view")) return new Response(null, { status: 403 });
    storeId = (await db.checklistRun.findUnique({ where: { id: att.entityId }, select: { storeId: true } }))?.storeId ?? null;
  } else if (att.entity === "people" || att.entity === "training" || att.entity === "coaching") {
    // People development documentation: owned by a staff member (any of their stores).
    if (!can(u, "people_development", "view")) return new Response(null, { status: 403 });
    const staffId =
      att.entity === "people"
        ? att.entityId
        : att.entity === "training"
          ? (await db.trainingRecord.findUnique({ where: { id: att.entityId }, select: { staffId: true } }))?.staffId
          : (await db.coachingRecord.findUnique({ where: { id: att.entityId }, select: { staffId: true } }))?.staffId;
    if (!staffId) return new Response(null, { status: 404 });
    const ids = await getAccessibleStoreIds();
    if (ids !== "ALL") {
      const any = await db.staffStoreAssignment.count({ where: { staffId } });
      const mine = await db.staffStoreAssignment.count({ where: { staffId, storeId: { in: ids } } });
      if (any > 0 && mine === 0) return new Response(null, { status: 403 });
    }
    return file(att, req);
  } else if (att.entity === "vm_guide") {
    // Head-office display guidelines are visible to everyone with the module.
    if (!can(u, "visual_merchandising", "view")) return new Response(null, { status: 403 });
    return file(att, req);
  } else if (att.entity === "vm_submission") {
    if (!can(u, "visual_merchandising", "view")) return new Response(null, { status: 403 });
    storeId = (await db.vmSubmission.findUnique({ where: { id: att.entityId }, select: { storeId: true } }))?.storeId ?? null;
  } else return new Response(null, { status: 403 });

  const ids = await getAccessibleStoreIds();
  if (!storeId || (ids !== "ALL" && !ids.includes(storeId))) return new Response(null, { status: 403 });
  return file(att, req);
}

/** Serve the bytes; ?download=1 asks the browser to save instead of showing. */
function file(att: { data: Uint8Array | Buffer; mime: string; size: number; filename: string }, req: Request) {
  const download = new URL(req.url).searchParams.get("download") === "1";

  return new Response(new Uint8Array(att.data), {
    headers: {
      "Content-Type": att.mime,
      "Content-Length": String(att.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${att.filename.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
